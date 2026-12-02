import { CookieOptions } from 'express';
import { StatusCodes } from 'http-status-codes';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { AuthServices } from './auth.service';
import config from '../../config';
import { USER_ROLE } from '../user/user.const';

const cookieOpts: CookieOptions = {
  httpOnly: true,
  secure: config.isProduction,
  sameSite: config.isProduction ? 'none' : 'lax',
  maxAge: 30 * 24 * 3600 * 1000,
};
const ok = (message: string) => ({ statusCode: StatusCodes.OK, success: true, message });

const loginUser = catchAsync(async (req, res) => {
  const result = await AuthServices.loginUser(req.body);
  res.cookie('refreshToken', result.refreshToken, cookieOpts);
  sendResponse(res, { ...ok('Login successful'), data: result });
});

/** dashboard login: only ADMIN accounts are accepted */
const loginAdmin = catchAsync(async (req, res) => {
  const result = await AuthServices.loginUser(req.body, USER_ROLE.ADMIN);
  res.cookie('refreshToken', result.refreshToken, cookieOpts);
  sendResponse(res, { ...ok('Login successful'), data: result });
});

const refreshToken = catchAsync(async (req, res) => {
  const token = req.body?.refreshToken || req.cookies?.refreshToken;
  sendResponse(res, { ...ok('New access token generated successfully'), data: await AuthServices.refreshToken(token) });
});

const logout = catchAsync(async (req, res) => {
  res.clearCookie('refreshToken', cookieOpts);
  sendResponse(res, { ...ok('Logged out'), data: await AuthServices.logout(req.user.id, req.body?.playerId) });
});

const getMe = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('User found'), data: await AuthServices.getMeAdmin(req.user.id) });
});

const changePassword = catchAsync(async (req, res) => {
  const result = await AuthServices.changePassword(req.user.id, req.body);
  res.cookie('refreshToken', result.refreshToken, cookieOpts);
  sendResponse(res, { ...ok('Password changed successfully'), data: result });
});

const forgotPassword = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Reset code sent'), data: await AuthServices.forgotPassword(req.body.email) });
});

const resendOtp = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('Code sent'), data: await AuthServices.resendOtp(req.body.email, req.body.purpose) });
});

const verifyOTP = catchAsync(async (req, res) => {
  sendResponse(res, { ...ok('OTP verified successfully'), data: await AuthServices.verifyOTP(req.body.email, req.body.otp) });
});

const verifyEmailOTP = catchAsync(async (req, res) => {
  const result = await AuthServices.verifyEmailOTP(req.body.email, req.body.otp);
  res.cookie('refreshToken', result.refreshToken, cookieOpts);
  sendResponse(res, { ...ok('Email verified successfully'), data: result });
});

const resetPassword = catchAsync(async (req, res) => {
  const result = await AuthServices.resetPassword(req.body.email, req.body.newPassword);
  sendResponse(res, { ...ok('Password reset successfully'), data: result });
});

const blockToggle = catchAsync(async (req, res) => {
  const result = await AuthServices.blockToggle(req.user.id, req.params.id);
  sendResponse(res, { ...ok(result?.isBlocked ? 'User blocked' : 'User unblocked'), data: result });
});

const deleteMe = catchAsync(async (req, res) => {
  res.clearCookie('refreshToken', cookieOpts);
  sendResponse(res, { ...ok('Account deleted'), data: await AuthServices.deleteMe(req.user, req.body.password) });
});

export const AuthControllers = {
  loginUser,
  loginAdmin,
  refreshToken,
  logout,
  getMe,
  changePassword,
  forgotPassword,
  resendOtp,
  verifyOTP,
  verifyEmailOTP,
  resetPassword,
  blockToggle,
  deleteMe,
};
