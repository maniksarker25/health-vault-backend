import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import path from 'path';
import router from './app/routes';
import privateFileRoutes from './app/routes/privateFiles';
import notFound from './app/middlewares/notFound';
import globalErrorHandler from './app/middlewares/globalErrorhandler';
import sanitize from './app/middlewares/sanitize';
import config from './app/config';

const app: Application = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    // allow the dashboard / mobile app (other origins) to display images
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(compression());
app.use(
  cors({
    origin(origin, cb) {
      // mobile apps / server-to-server calls send no Origin header
      if (!origin || config.cors_origins.includes(origin)) return cb(null, true);
      cb(null, false);
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(sanitize);

// brute-force protection for credential / OTP endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, statusCode: 429, message: 'Too many attempts, try again later' },
});
app.use(
  [
    '/api/v1/auth/login',
    '/api/v1/auth/forgot-password',
    '/api/v1/auth/verify-otp',
    '/api/v1/auth/verify-email-otp',
    '/api/v1/auth/reset-password',
    '/api/v1/auth/resend-otp',
    '/api/v1/user/register',
  ],
  authLimiter,
);
app.use(
  '/api/v1',
  rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }),
);

// legacy local files uploaded before the S3 migration (new files are on S3 / CloudFront)
const staticOpts = { maxAge: '7d', index: false, dotfiles: 'deny' as const };
app.use('/uploads/images/profile', express.static(path.join(process.cwd(), 'uploads/images/profile'), staticOpts));
app.use('/uploads/images/article_image', express.static(path.join(process.cwd(), 'uploads/images/article_image'), staticOpts));
// private uploads (medical documents, insurance, ID) streamed from S3 -> owner or admin only
app.use('/uploads', privateFileRoutes);

app.use('/api/v1', router);

app.get('/', (_req: Request, res: Response) => {
  res.json({ success: true, message: 'Health Vault API is running' });
});
app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.use(notFound);
app.use(globalErrorHandler);

export default app;
