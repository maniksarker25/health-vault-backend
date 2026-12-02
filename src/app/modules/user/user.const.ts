export const USER_ROLE = {
  ADMIN: 'ADMIN',
  NORMALUSER: 'NORMALUSER',
  PROVIDER: 'PROVIDER',
} as const;
export type ENUM_USER_ROLE = (typeof USER_ROLE)[keyof typeof USER_ROLE];

/** fields that must never leave the API */
export const USER_PRIVATE_FIELDS = {
  password: 0,
  verifyEmailOTP: 0,
  verifyEmailOTPExpire: 0,
  resetOTP: 0,
  resetOTPExpire: 0,
  isResetOTPVerified: 0,
  otpAttempts: 0,
  playerIds: 0,
  __v: 0,
} as const;

/** safe user fields used inside $lookup sub-pipelines */
export const USER_PUBLIC_PROJECTION = {
  _id: 1,
  fullName: 1,
  email: 1,
  phone: 1,
  role: 1,
  isBlocked: 1,
  language: 1,
  createdAt: 1,
} as const;
