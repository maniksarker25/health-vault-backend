import crypto from 'crypto';

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

export const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

/** OTPs are stored hashed, like passwords */
export const hashOtp = (otp: string) => crypto.createHash('sha256').update(otp).digest('hex');

export const otpMatches = (otp: string, hashed?: string | null) => {
  if (!hashed) return false;
  const a = Buffer.from(hashOtp(otp));
  const b = Buffer.from(hashed);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
