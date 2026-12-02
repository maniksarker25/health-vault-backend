import jwt, { JwtPayload, Secret, SignOptions } from 'jsonwebtoken';
import { StatusCodes } from 'http-status-codes';
import AppError from '../errors/AppError';
import config from '../config';

export type TTokenPayload = { id: string; profileId?: string; email: string; role: string };

export const generateToken = (payload: TTokenPayload, secret: string, expiresIn: string) =>
  jwt.sign(payload, secret, { algorithm: 'HS256', expiresIn } as SignOptions);

export const verifyToken = (token: string, secret: Secret) => {
  try {
    return jwt.verify(token, secret) as JwtPayload;
  } catch {
    throw new AppError(StatusCodes.UNAUTHORIZED, 'Invalid or expired token');
  }
};

export const issueTokens = (payload: TTokenPayload) => ({
  accessToken: generateToken(payload, config.jwt_access_secret, config.jwt_access_expires_in),
  refreshToken: generateToken(payload, config.jwt_refresh_secret, config.jwt_refresh_expires_in),
});
