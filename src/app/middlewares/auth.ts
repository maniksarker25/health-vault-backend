import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { StatusCodes } from 'http-status-codes';
import catchAsync from '../utils/catchAsync';
import AppError from '../errors/AppError';
import config from '../config';
import { TUserRole } from '../modules/user/user.interface';
import { User } from '../modules/user/user.model';

export const extractToken = (header?: string) => {
  if (!header) return null;
  return header.startsWith('Bearer ') ? header.slice(7).trim() : header.trim();
};

export const verifyAccessToken = (token: string): JwtPayload => {
  try {
    return jwt.verify(token, config.jwt_access_secret) as JwtPayload;
  } catch {
    throw new AppError(StatusCodes.UNAUTHORIZED, 'Invalid or expired token');
  }
};

/**
 * Verifies the JWT, re-checks the user in the database (blocked, verified,
 * password changed) and enforces the allowed roles.
 * Sets req.user = { id, profileId, email, role }.
 */
const auth = (...requiredRoles: TUserRole[]) => {
  return catchAsync(async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractToken(req.headers.authorization);
    if (!token) {
      throw new AppError(StatusCodes.UNAUTHORIZED, 'You are not logged in! Please login to get access');
    }
    const decoded = verifyAccessToken(token);

    const user = await User.findById(decoded.id)
      .select('email role profileId isBlocked isVerifyEmailOTPVerified passwordChangedAt')
      .lean();
    if (!user) throw new AppError(StatusCodes.UNAUTHORIZED, 'User not found');
    if (user.isBlocked) throw new AppError(StatusCodes.FORBIDDEN, 'User is Blocked');
    if (!user.isVerifyEmailOTPVerified) {
      throw new AppError(StatusCodes.FORBIDDEN, 'User is not verified');
    }
    if (user.passwordChangedAt && decoded.iat) {
      const changedAt = Math.floor(new Date(user.passwordChangedAt).getTime() / 1000);
      if (decoded.iat < changedAt) {
        throw new AppError(StatusCodes.UNAUTHORIZED, 'Password recently changed. Please log in again.');
      }
    }
    if (requiredRoles.length && !requiredRoles.includes(user.role)) {
      throw new AppError(StatusCodes.FORBIDDEN, 'You do not have permission to access this resource');
    }

    req.user = {
      ...decoded,
      id: String(user._id),
      profileId: user.profileId,
      email: user.email,
      role: user.role,
    };
    next();
  });
};

export default auth;
