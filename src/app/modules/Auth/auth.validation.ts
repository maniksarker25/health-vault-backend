import { z } from 'zod';

const email = z.string({ required_error: 'email is required' }).trim().toLowerCase().email('Invalid email');
const otp = z.string({ required_error: 'otp is required' }).regex(/^\d{6}$/, 'OTP must be 6 digits');
const newPassword = z
  .string({ required_error: 'New password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(128);

const loginValidationSchema = z.object({
  body: z.object({
    email,
    password: z.string({ required_error: 'password is required' }).min(1),
    playerId: z.string().max(200).optional(),
  }),
});
const passwordChangeValidationSchema = z.object({
  body: z.object({ oldPassword: z.string().min(1), newPassword }),
});
const forgotPasswordValidationSchema = z.object({ body: z.object({ email }) });
const resendOtpValidationSchema = z.object({
  body: z.object({ email, purpose: z.enum(['verify', 'reset']).default('verify') }),
});
const verifyOTPValidationSchema = z.object({ body: z.object({ email, otp }) });
const resetPasswordValidationSchema = z.object({ body: z.object({ email, newPassword }) });
const refreshValidationSchema = z.object({ body: z.object({ refreshToken: z.string().optional() }).optional() });
const logoutValidationSchema = z.object({ body: z.object({ playerId: z.string().optional() }).optional() });
const deleteMeValidationSchema = z.object({
  body: z.object({ password: z.string({ required_error: 'password is required to delete the account' }).min(1) }),
});

export const AuthValidation = {
  loginValidationSchema,
  passwordChangeValidationSchema,
  forgotPasswordValidationSchema,
  resendOtpValidationSchema,
  verifyOTPValidationSchema,
  resetPasswordValidationSchema,
  refreshValidationSchema,
  logoutValidationSchema,
  deleteMeValidationSchema,
};
