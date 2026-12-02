/* eslint-disable no-unused-vars */
import { Model, Types } from 'mongoose';
import { USER_ROLE } from './user.const';

export type TUserRole = keyof typeof USER_ROLE;

export type TNotificationPreferences = {
  appointments: boolean;
  reminders: boolean;
  insurance: boolean;
  general: boolean;
};

export type TUser = {
  _id?: Types.ObjectId;
  fullName: string;
  email: string;
  phone: string;
  password: string;
  profileId?: string;
  role: TUserRole;
  isBlocked: boolean;
  passwordChangedAt?: Date;
  resetOTP?: string;
  verifyEmailOTP?: string;
  resetOTPExpire?: Date;
  verifyEmailOTPExpire?: Date;
  isResetOTPVerified?: boolean;
  isVerifyEmailOTPVerified?: boolean;
  otpAttempts?: number;
  playerIds: string[];
  language: 'en' | 'el';
  notificationPreferences: TNotificationPreferences;
  privacyConsentAt?: Date;
  lastLoginAt?: Date;
  createdAt?: Date;
};

export type TLoginUser = {
  email: string;
  password: string;
  playerId?: string;
};

export interface UserModel extends Model<TUser> {
  isPasswordMatch(plainTextPass: string, hashedPass: string): Promise<boolean>;
}
