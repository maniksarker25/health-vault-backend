/* eslint-disable no-console */
import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.join(process.cwd(), '.env') });

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.coerce.number().default(3333),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  BCRYPT_SALT: z.coerce.number().int().min(8).max(15).default(10),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET is too short'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET is too short'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('1d'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),

  // public URL of this API (used to build share links / file links)
  SERVER_URL: z.string().url().default('http://localhost:3333'),
  // comma separated list of allowed browser origins (dashboard etc.)
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  // all schedule times (reminders, charts) are evaluated in this timezone
  APP_TIMEZONE: z.string().default('Europe/Athens'),

  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().default('Health Vault <no-reply@healthvault.app>'),

  ONESIGNAL_APP_ID: z.string().optional(),
  ONESIGNAL_API_KEY: z.string().optional(),

  ADMIN_EMAIL: z.string().email('ADMIN_EMAIL must be a valid email'),
  ADMIN_PASSWORD: z.string().min(8, 'ADMIN_PASSWORD must be 8+ characters'),
  ADMIN_PHONE: z.string().default('0000000000'),

  MAX_UPLOAD_MB: z.coerce.number().default(10),

  // AWS S3 file storage (same setup as kevo-backend)
  AWS_REGION: z.string().min(1, 'AWS_REGION is required'),
  AWS_ACCESS_KEY_ID: z.string().min(1, 'AWS_ACCESS_KEY_ID is required'),
  AWS_SECRET_ACCESS_KEY: z.string().min(1, 'AWS_SECRET_ACCESS_KEY is required'),
  AWS_S3_BUCKET_NAME: z.string().min(1, 'AWS_S3_BUCKET_NAME is required'),
  // public files (profile / article images) are served through CloudFront
  CLOUDFRONT_URL: z.string().url('CLOUDFRONT_URL must be a URL like https://dxxxx.cloudfront.net'),
  // optional: S3-compatible endpoint (MinIO / local testing). Leave empty for AWS.
  AWS_S3_ENDPOINT: z.string().url().optional().or(z.literal('')),
});

// Backwards compatibility with the old variable names
const raw = {
  ...process.env,
  SMTP_USER: process.env.SMTP_USER ?? process.env.EMAIL_FOR_MAILER,
  SMTP_PASS: process.env.SMTP_PASS ?? process.env.EMAIL_PASSWORD,
  ADMIN_EMAIL: process.env.ADMIN_EMAIL ?? process.env.admin_email,
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? process.env.admin_password,
};

const parsed = envSchema.safeParse(raw);
if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  for (const issue of parsed.error.issues) {
    console.error(`   - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}
const env = parsed.data;

export default {
  NODE_ENV: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',
  port: env.PORT,
  database_url: env.DATABASE_URL,
  bcrypt_salt: env.BCRYPT_SALT,
  jwt_access_secret: env.JWT_ACCESS_SECRET,
  jwt_refresh_secret: env.JWT_REFRESH_SECRET,
  jwt_access_expires_in: env.JWT_ACCESS_EXPIRES_IN,
  jwt_refresh_expires_in: env.JWT_REFRESH_EXPIRES_IN,
  server_url: env.SERVER_URL.replace(/\/$/, ''),
  cors_origins: env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  timezone: env.APP_TIMEZONE,
  smtp: {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.EMAIL_FROM,
  },
  onesignal: {
    appId: env.ONESIGNAL_APP_ID,
    apiKey: env.ONESIGNAL_API_KEY,
  },
  admin_email: env.ADMIN_EMAIL,
  admin_password: env.ADMIN_PASSWORD,
  admin_phone: env.ADMIN_PHONE,
  max_upload_bytes: env.MAX_UPLOAD_MB * 1024 * 1024,
  aws: {
    region: env.AWS_REGION,
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    bucket: env.AWS_S3_BUCKET_NAME,
    cloudfrontUrl: env.CLOUDFRONT_URL.replace(/\/$/, ''),
    endpoint: env.AWS_S3_ENDPOINT || undefined,
  },
};
