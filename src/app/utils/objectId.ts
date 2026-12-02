import { Types } from 'mongoose';
import { StatusCodes } from 'http-status-codes';
import AppError from '../errors/AppError';

export const isValidObjectId = (id: unknown): id is string =>
  typeof id === 'string' && Types.ObjectId.isValid(id) && /^[a-f\d]{24}$/i.test(id);

/** converts to ObjectId, throws 400 when the value is not a valid id */
export const toObjectId = (id: unknown, field = 'id') => {
  if (id instanceof Types.ObjectId) return id;
  if (!isValidObjectId(id)) {
    throw new AppError(StatusCodes.BAD_REQUEST, `Invalid ${field}`);
  }
  return new Types.ObjectId(id);
};
