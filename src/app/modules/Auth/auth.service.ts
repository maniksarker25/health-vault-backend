import { StatusCodes } from 'http-status-codes';
import AppError from '../../errors/AppError';
import { TLoginUser } from '../user/user.interface';
import { User } from '../user/user.model';
import config from '../../config';
import { issueTokens, generateToken, verifyToken, TTokenPayload } from '../../utils/generateToken';
import { emailSender, otpEmailTemplate } from '../../utils/emailSender';
import { USER_ROLE } from '../user/user.const';
import { generateOtp, hashOtp, otpMatches, OTP_MAX_ATTEMPTS, OTP_TTL_MS } from '../../utils/otp';
import { UserServices } from '../user/user.service';
import { notifyAdmins } from '../notification/notification.dispatch';
import Provider from '../provider/provider.model';
import { toObjectId } from '../../utils/objectId';
import UserGdpr from '../user/user.gdpr';

const tokenPayload = (u: { _id: unknown; profileId?: string; email: string; role: string }): TTokenPayload => ({
  id: String(u._id),
  profileId: u.profileId,
  email: u.email,
  role: u.role,
});

/** registers a push device for this user only (a device belongs to one account) */
const attachPlayerId = async (userId: unknown, playerId?: string) => {
  if (!playerId) return;
  await User.updateMany({ playerIds: playerId, _id: { $ne: userId } }, { $pull: { playerIds: playerId } });
  await User.updateOne({ _id: userId }, { $addToSet: { playerIds: playerId } });
};

const loginUser = async (payload: TLoginUser, requiredRole?: string) => {
  const user = await User.findOne({ email: payload.email.toLowerCase().trim() }).select(
    'password email role profileId isBlocked isVerifyEmailOTPVerified',
  );
  if (!user || !(await User.isPasswordMatch(payload.password, user.password))) {
    throw new AppError(StatusCodes.UNAUTHORIZED, 'Invalid email or password');
  }
  if (requiredRole && user.role !== requiredRole) {
    throw new AppError(StatusCodes.FORBIDDEN, 'You do not have access to this application');
  }
  if (user.isBlocked) throw new AppError(StatusCodes.FORBIDDEN, 'Your account is blocked. Contact support.');
  if (!user.isVerifyEmailOTPVerified) {
    throw new AppError(StatusCodes.FORBIDDEN, 'Email is not verified. Please verify with the OTP sent to your email.');
  }

  await Promise.all([
    attachPlayerId(user._id, payload.playerId),
    User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } }),
  ]);
  const jwtPayload = tokenPayload(user);
  const tokens = issueTokens(jwtPayload);
  const me = await UserServices.getMeFromDb(String(user._id));
  return { ...tokens, jwtPayload, user: me, profileData: me.profile };
};

const refreshToken = async (token?: string) => {
  if (!token) throw new AppError(StatusCodes.UNAUTHORIZED, 'Refresh token is required');
  const decoded = verifyToken(token, config.jwt_refresh_secret);
  const user = await User.findById(decoded.id)
    .select('email role profileId isBlocked passwordChangedAt')
    .lean();
  if (!user || user.isBlocked) throw new AppError(StatusCodes.UNAUTHORIZED, 'User not found or blocked');
  if (user.passwordChangedAt && decoded.iat && decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    throw new AppError(StatusCodes.UNAUTHORIZED, 'Password recently changed. Please log in again.');
  }
  const payload = tokenPayload(user);
  return {
    accessToken: generateToken(payload, config.jwt_access_secret, config.jwt_access_expires_in),
  };
};

const logout = async (userId: string, playerId?: string) => {
  if (playerId) await User.updateOne({ _id: toObjectId(userId) }, { $pull: { playerIds: playerId } });
  return { message: 'Logged out' };
};

const changePassword = async (userId: string, payload: { oldPassword: string; newPassword: string }) => {
  const user = await User.findById(toObjectId(userId)).select('password role email profileId');
  if (!user) throw new AppError(StatusCodes.NOT_FOUND, 'User not found');
  if (!(await User.isPasswordMatch(payload.oldPassword, user.password))) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'Old password is incorrect');
  }
  user.password = payload.newPassword;
  // 1s in the past so the new token issued right after is still valid
  user.passwordChangedAt = new Date(Date.now() - 1000);
  await user.save();
  return issueTokens(tokenPayload(user));
};

/* -------------------- OTP flows -------------------- */

const sendResetOtp = async (email: string) => {
  const otp = generateOtp();
  const user = await User.findOneAndUpdate(
    { email },
    {
      $set: {
        resetOTP: hashOtp(otp),
        resetOTPExpire: new Date(Date.now() + OTP_TTL_MS),
        isResetOTPVerified: false,
        otpAttempts: 0,
      },
    },
  ).lean();
  if (user) await emailSender(email, otpEmailTemplate('Password reset code', otp), 'Health Vault password reset');
};

const sendVerifyOtp = async (email: string) => {
  const user = await User.findOne({ email }).select('isVerifyEmailOTPVerified').lean();
  if (!user) return;
  if (user.isVerifyEmailOTPVerified) throw new AppError(StatusCodes.BAD_REQUEST, 'Email is already verified');
  const otp = generateOtp();
  await User.updateOne(
    { _id: user._id },
    { $set: { verifyEmailOTP: hashOtp(otp), verifyEmailOTPExpire: new Date(Date.now() + OTP_TTL_MS), otpAttempts: 0 } },
  );
  await emailSender(email, otpEmailTemplate('Verify your email', otp), 'Verify your Health Vault account');
};

// same answer whether the email exists or not (no account enumeration)
const forgotPassword = async (email: string) => {
  await sendResetOtp(email.toLowerCase().trim());
  return { message: 'If this email is registered, a reset code has been sent' };
};

const resendOtp = async (email: string, purpose: 'verify' | 'reset') => {
  const normalized = email.toLowerCase().trim();
  if (purpose === 'reset') await sendResetOtp(normalized);
  else await sendVerifyOtp(normalized);
  return { message: 'If this email is registered, a new code has been sent' };
};

const checkOtp = async (
  email: string,
  otp: string,
  hashField: 'resetOTP' | 'verifyEmailOTP',
  expireField: 'resetOTPExpire' | 'verifyEmailOTPExpire',
) => {
  const user = await User.findOne({ email: email.toLowerCase().trim() }).select(
    `${hashField} ${expireField} otpAttempts email role profileId isVerifyEmailOTPVerified`,
  );
  if (!user || !user[hashField] || !user[expireField]) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'Invalid or expired code. Request a new one.');
  }
  if ((user.otpAttempts ?? 0) >= OTP_MAX_ATTEMPTS) {
    throw new AppError(StatusCodes.TOO_MANY_REQUESTS, 'Too many wrong attempts. Request a new code.');
  }
  if ((user[expireField] as Date) < new Date()) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'Code expired. Request a new one.');
  }
  if (!otpMatches(otp, user[hashField] as string)) {
    await User.updateOne({ _id: user._id }, { $inc: { otpAttempts: 1 } });
    throw new AppError(StatusCodes.BAD_REQUEST, 'Incorrect code');
  }
  return user;
};

const verifyOTP = async (email: string, otp: string) => {
  const user = await checkOtp(email, otp, 'resetOTP', 'resetOTPExpire');
  await User.updateOne(
    { _id: user._id },
    { $set: { isResetOTPVerified: true, otpAttempts: 0 }, $unset: { resetOTP: 1 } },
  );
  return { message: 'Code verified. You can now set a new password.' };
};

const verifyEmailOTP = async (email: string, otp: string) => {
  const user = await checkOtp(email, otp, 'verifyEmailOTP', 'verifyEmailOTPExpire');
  await User.updateOne(
    { _id: user._id },
    {
      $set: { isVerifyEmailOTPVerified: true, otpAttempts: 0 },
      $unset: { verifyEmailOTP: 1, verifyEmailOTPExpire: 1 },
    },
  );
  if (user.role === USER_ROLE.PROVIDER) {
    const provider = await Provider.findOne({ user: user._id }).select('fullName').lean();
    await notifyAdmins({
      type: 'PROVIDER',
      template: 'PROVIDER_REGISTERED',
      params: { name: provider?.fullName ?? user.email },
      data: { providerId: String(provider?._id ?? '') },
    });
  }
  // log the user in right away
  const tokens = issueTokens(tokenPayload(user));
  const me = await UserServices.getMeFromDb(String(user._id));
  return { message: 'Email verified successfully', ...tokens, user: me };
};

const resetPassword = async (email: string, newPassword: string) => {
  const user = await User.findOne({ email: email.toLowerCase().trim() }).select(
    'password isResetOTPVerified resetOTPExpire email role profileId',
  );
  if (!user || !user.isResetOTPVerified || !user.resetOTPExpire || user.resetOTPExpire < new Date()) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'Code not verified or expired. Start again.');
  }
  user.password = newPassword;
  user.passwordChangedAt = new Date(Date.now() - 1000);
  user.isResetOTPVerified = false;
  user.resetOTPExpire = undefined;
  await user.save();
  return issueTokens(tokenPayload(user));
};

/* -------------------- admin -------------------- */

const blockToggle = async (adminUserId: string, id: string) => {
  const target = await User.findById(toObjectId(id)).select('role isBlocked').lean();
  if (!target) throw new AppError(StatusCodes.NOT_FOUND, 'User not found');
  if (target.role === USER_ROLE.ADMIN) throw new AppError(StatusCodes.FORBIDDEN, 'Admins cannot be blocked');
  // blocking also removes push devices so no more notifications are delivered
  const update = target.isBlocked
    ? { $set: { isBlocked: false } }
    : { $set: { isBlocked: true, playerIds: [] } };
  const result = await User.findByIdAndUpdate(target._id, update, { new: true })
    .select('fullName email role isBlocked')
    .lean();
  return result;
};

const getMeAdmin = (userId: string) => UserServices.getMeFromDb(userId);

const deleteMe = async (user: { id: string; role: string }, password: string) => {
  const account = await User.findById(toObjectId(user.id)).select('password role');
  if (!account) throw new AppError(StatusCodes.NOT_FOUND, 'User not found');
  if (!(await User.isPasswordMatch(password, account.password))) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'Password is incorrect');
  }
  if (account.role === USER_ROLE.ADMIN) {
    const admins = await User.countDocuments({ role: USER_ROLE.ADMIN });
    if (admins <= 1) throw new AppError(StatusCodes.BAD_REQUEST, 'The last admin account cannot be deleted');
  }
  await UserGdpr.eraseUser(user.id);
  return { message: 'Your account and all related data were permanently deleted' };
};

export const AuthServices = {
  loginUser,
  refreshToken,
  logout,
  getMeAdmin,
  changePassword,
  forgotPassword,
  resendOtp,
  resetPassword,
  verifyOTP,
  verifyEmailOTP,
  blockToggle,
  deleteMe,
};
