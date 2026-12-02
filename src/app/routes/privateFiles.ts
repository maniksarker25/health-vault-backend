import express from 'express';
import path from 'path';
import { StatusCodes } from 'http-status-codes';
import auth from '../middlewares/auth';
import AppError from '../errors/AppError';
import catchAsync from '../utils/catchAsync';
import { streamS3Object } from '../helper/s3Client';
import { USER_ROLE } from '../modules/user/user.const';

const router = express.Router();

/**
 * GET /uploads/private/:userId/<folder>/<file>
 * Requires `Authorization: Bearer <token>`.
 * Only the owner of the folder or an admin can read the file; it is streamed from S3.
 */
router.get(
  '/private/:userId/*',
  auth(USER_ROLE.ADMIN, USER_ROLE.NORMALUSER, USER_ROLE.PROVIDER),
  catchAsync(async (req, res) => {
    const { userId } = req.params;
    if (!/^[a-f\d]{24}$/i.test(userId)) throw new AppError(StatusCodes.NOT_FOUND, 'File not found');
    if (req.user.id !== userId && req.user.role !== USER_ROLE.ADMIN) {
      throw new AppError(StatusCodes.FORBIDDEN, 'You cannot access this file');
    }
    const key = path.posix.normalize(`uploads/private/${userId}/${req.params[0] ?? ''}`);
    if (!key.startsWith(`uploads/private/${userId}/`)) throw new AppError(StatusCodes.NOT_FOUND, 'File not found');
    await streamS3Object(key, res);
  }),
);

export default router;
