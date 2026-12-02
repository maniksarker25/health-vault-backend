import { model, Schema } from 'mongoose';
import bcrypt from 'bcrypt';
import { TUser, UserModel } from './user.interface';
import config from '../../config';
import { USER_ROLE } from './user.const';

const userSchema = new Schema<TUser, UserModel>(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true },
    profileId: { type: String, index: true },
    role: { type: String, enum: Object.values(USER_ROLE), required: true },
    isBlocked: { type: Boolean, default: false },
    passwordChangedAt: { type: Date },
    resetOTP: { type: String },
    verifyEmailOTP: { type: String },
    resetOTPExpire: { type: Date },
    verifyEmailOTPExpire: { type: Date },
    isResetOTPVerified: { type: Boolean, default: false },
    isVerifyEmailOTPVerified: { type: Boolean, default: false },
    otpAttempts: { type: Number, default: 0 },
    playerIds: { type: [String], default: [] },
    language: { type: String, enum: ['en', 'el'], default: 'en' },
    notificationPreferences: {
      appointments: { type: Boolean, default: true },
      reminders: { type: Boolean, default: true },
      insurance: { type: Boolean, default: true },
      general: { type: Boolean, default: true },
    },
    privacyConsentAt: { type: Date },
    lastLoginAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.password;
        delete ret.verifyEmailOTP;
        delete ret.resetOTP;
        delete ret.otpAttempts;
        delete ret.playerIds;
        return ret;
      },
    },
  },
);

userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ playerIds: 1 });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, config.bcrypt_salt);
  next();
});

userSchema.statics.isPasswordMatch = async function (plain: string, hashed: string) {
  return bcrypt.compare(plain, hashed);
};

export const User = model<TUser, UserModel>('User', userSchema);
