import { StatusCodes } from 'http-status-codes';
import mongoose, { Types } from 'mongoose';
import crypto from 'crypto';
import { z } from 'zod';
import AppError from '../../errors/AppError';
import { User } from './user.model';
import { TUserRole } from './user.interface';
import { USER_PRIVATE_FIELDS, USER_ROLE } from './user.const';
import NormalUser from '../normalUser/normalUser.model';
import Provider from '../provider/provider.model';
import ProviderTypes from '../providerTypes/providerTypes.model';
import Service from '../service/service.model';
import Admin from '../admin/admin.model';
import { emailSender, otpEmailTemplate } from '../../utils/emailSender';
import { generateOtp, hashOtp, OTP_TTL_MS } from '../../utils/otp';
import unlinkFile, { moveToUserDir, removeUserPrivateDir } from '../../utils/unLinkFile';
import { toObjectId } from '../../utils/objectId';
import {
  adminUpdate,
  normalUserRegister,
  normalUserUpdate,
  providerRegister,
  providerUpdate,
} from './user.validation';

type TRegister = z.infer<typeof normalUserRegister> | z.infer<typeof providerRegister>;
type TFiles = { profile_image?: string; identification_images?: string };

const USER_KEYS = ['fullName', 'email', 'password', 'phone', 'role', 'language'] as const;

const generateMembershipId = () => `HV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

/** validates services: must exist, be active and belong to the provider type */
const assertServices = async (serviceIds: string[], providerTypeKey: string) => {
  if (!serviceIds.length) return [];
  const ids = serviceIds.map((id) => toObjectId(id, 'serviceId'));
  const count = await Service.countDocuments({
    _id: { $in: ids },
    isDeleted: false,
    providerType: providerTypeKey,
  });
  if (count !== ids.length) {
    throw new AppError(StatusCodes.BAD_REQUEST, 'One or more services are invalid for this provider type');
  }
  return ids;
};

/** removes an unverified account (and its profile) so the email can register again */
const removeUnverifiedAccount = async (userId: Types.ObjectId) => {
  const [np, pr] = await Promise.all([
    NormalUser.findOneAndDelete({ user: userId }).lean(),
    Provider.findOneAndDelete({ user: userId }).lean(),
  ]);
  unlinkFile(np?.profile_image);
  unlinkFile(pr?.profile_image);
  await Promise.all([User.deleteOne({ _id: userId }), removeUserPrivateDir(String(userId))]);
};

const createUserIntoDB = async (payload: TRegister, files: TFiles) => {
  const existing = await User.findOne({ email: payload.email }).select('isVerifyEmailOTPVerified').lean();
  if (existing?.isVerifyEmailOTPVerified) {
    throw new AppError(StatusCodes.CONFLICT, 'Email is already in use');
  }
  if (existing) await removeUnverifiedAccount(existing._id);

  // provider specific validation BEFORE writing anything
  let providerTypeKey = '';
  let serviceIds: Types.ObjectId[] = [];
  if (payload.role === USER_ROLE.PROVIDER) {
    if (!files.identification_images) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'identification_images file is required for providers');
    }
    const type = await ProviderTypes.findOne({ _id: toObjectId(payload.providerTypeId), isActive: true }).lean();
    if (!type) throw new AppError(StatusCodes.BAD_REQUEST, 'Invalid provider type');
    providerTypeKey = type.key;
    if (type.key === 'DOCTOR' && (!payload.specialization || !payload.medicalLicenseNumber)) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'specialization and medicalLicenseNumber are required for doctors');
    }
    serviceIds = await assertServices(payload.serviceId ?? [], providerTypeKey);
  }

  const otp = generateOtp();
  const session = await mongoose.startSession();
  let userId: Types.ObjectId;
  let movedIdentification: string | undefined;
  try {
    session.startTransaction();
    const userData: Record<string, unknown> = {};
    USER_KEYS.forEach((k) => {
      if (payload[k] !== undefined) userData[k] = payload[k];
    });
    const [user] = await User.create(
      [
        {
          ...userData,
          playerIds: payload.playerId ? [payload.playerId] : [],
          verifyEmailOTP: hashOtp(otp),
          verifyEmailOTPExpire: new Date(Date.now() + OTP_TTL_MS),
          privacyConsentAt: new Date(),
        },
      ],
      { session },
    );
    userId = user._id;

    const { password, email, phone, role, playerId, acceptPrivacyPolicy, language, ...profileData } = payload;
    let profileId: Types.ObjectId;
    if (payload.role === USER_ROLE.NORMALUSER) {
      const [profile] = await NormalUser.create(
        [
          {
            ...profileData,
            user: user._id,
            profile_image: files.profile_image,
            membershipId: payload.membershipId || generateMembershipId(),
            emergencyContact: payload.emergencyContact ?? payload.emergencyContacts?.[0]?.phone,
          },
        ],
        { session },
      );
      profileId = profile._id;
    } else {
      const identification = await moveToUserDir(files.identification_images!, String(user._id), 'identification');
      movedIdentification = identification;
      const [profile] = await Provider.create(
        [
          {
            ...profileData,
            user: user._id,
            serviceId: serviceIds,
            providerTypeId: toObjectId((payload as z.infer<typeof providerRegister>).providerTypeId),
            profile_image: files.profile_image,
            identification_images: identification,
            approvalStatus: 'PENDING',
            isVerified: false,
          },
        ],
        { session },
      );
      profileId = profile._id;
    }
    await User.updateOne({ _id: user._id }, { profileId: String(profileId) }, { session });
    await session.commitTransaction();
  } catch (error) {
    await session.abortTransaction();
    unlinkFile(files.profile_image);
    unlinkFile(movedIdentification ?? files.identification_images);
    throw error;
  } finally {
    await session.endSession();
  }

  const mailed = await emailSender(payload.email, otpEmailTemplate('Verify your email', otp), 'Verify your Health Vault account');
  return {
    _id: userId,
    email: payload.email,
    role: payload.role,
    isVerifyEmailOTPVerified: false,
    emailSent: mailed,
  };
};

/** current user + role profile in one aggregation */
const getMeFromDb = async (userId: string) => {
  const [result] = await User.aggregate([
    { $match: { _id: toObjectId(userId) } },
    { $lookup: { from: 'normalusers', localField: '_id', foreignField: 'user', as: 'normalUser' } },
    { $lookup: { from: 'admins', localField: '_id', foreignField: 'user', as: 'admin' } },
    {
      $lookup: {
        from: 'providers',
        localField: '_id',
        foreignField: 'user',
        as: 'provider',
        pipeline: [
          { $lookup: { from: 'providertypes', localField: 'providerTypeId', foreignField: '_id', as: 'providerType' } },
          {
            $lookup: {
              from: 'services',
              localField: 'serviceId',
              foreignField: '_id',
              as: 'services',
              pipeline: [{ $match: { isDeleted: false } }, { $project: { title: 1, price: 1, providerType: 1 } }],
            },
          },
          { $set: { providerType: { $first: '$providerType' } } },
        ],
      },
    },
    {
      $set: {
        profile: {
          $switch: {
            branches: [
              { case: { $eq: ['$role', USER_ROLE.NORMALUSER] }, then: { $first: '$normalUser' } },
              { case: { $eq: ['$role', USER_ROLE.PROVIDER] }, then: { $first: '$provider' } },
              { case: { $eq: ['$role', USER_ROLE.ADMIN] }, then: { $first: '$admin' } },
            ],
            default: null,
          },
        },
      },
    },
    { $project: { ...USER_PRIVATE_FIELDS, normalUser: 0, provider: 0, admin: 0 } },
  ]);
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'User not found');
  return result;
};

const PROFILE_SCHEMAS = {
  NORMALUSER: normalUserUpdate,
  PROVIDER: providerUpdate,
  ADMIN: adminUpdate,
} as const;

const updateMyProfileIntoDB = async (
  userId: string,
  role: TUserRole,
  body: Record<string, unknown>,
  profileImage?: string,
) => {
  const data = PROFILE_SCHEMAS[role].parse({
    ...body,
    ...(profileImage ? { profile_image: profileImage } : {}),
  }) as Record<string, unknown>;

  const { fullName, phone, ...profileFields } = data;
  if (fullName) profileFields.fullName = fullName;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Model: any = role === USER_ROLE.NORMALUSER ? NormalUser : role === USER_ROLE.PROVIDER ? Provider : Admin;
  const uid = toObjectId(userId);

  if (role === USER_ROLE.PROVIDER && Array.isArray(profileFields.serviceId)) {
    const provider = await Provider.findOne({ user: uid }).select('providerTypeId').lean();
    const type = provider && (await ProviderTypes.findById(provider.providerTypeId).select('key').lean());
    profileFields.serviceId = await assertServices(profileFields.serviceId as string[], type?.key ?? '');
  }

  const previous = await Model.findOne({ user: uid }).select('profile_image').lean();
  if (!previous) throw new AppError(StatusCodes.NOT_FOUND, 'Profile not found');

  const userUpdate: Record<string, unknown> = {};
  if (fullName) userUpdate.fullName = fullName;
  if (phone) userUpdate.phone = phone;

  const [profile] = await Promise.all([
    Model.findOneAndUpdate({ user: uid }, { $set: profileFields }, { new: true, runValidators: true }).lean(),
    Object.keys(userUpdate).length ? User.updateOne({ _id: uid }, { $set: userUpdate }, { runValidators: true }) : null,
  ]);

  if (profileImage && previous.profile_image && previous.profile_image !== profileImage) {
    unlinkFile(previous.profile_image);
  }
  return profile;
};

const updateSettings = async (
  userId: string,
  payload: { language?: 'en' | 'el'; notificationPreferences?: Record<string, boolean> },
) => {
  const set: Record<string, unknown> = {};
  if (payload.language) set.language = payload.language;
  Object.entries(payload.notificationPreferences ?? {}).forEach(([k, v]) => {
    set[`notificationPreferences.${k}`] = v;
  });
  const result = await User.findByIdAndUpdate(toObjectId(userId), { $set: set }, { new: true })
    .select('language notificationPreferences')
    .lean();
  if (!result) throw new AppError(StatusCodes.NOT_FOUND, 'User not found');
  return result;
};

export const UserServices = {
  createUserIntoDB,
  getMeFromDb,
  updateMyProfileIntoDB,
  updateSettings,
};
