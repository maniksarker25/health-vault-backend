/* eslint-disable no-console */
import { ZodError } from 'zod';
import { ErrorRequestHandler, Request } from 'express';
import multer from 'multer';
import handleZodError from '../errors/handleZodError';
import { TErrorSources } from '../interface/error';
import handleValidationError from '../errors/handleValidationError';
import handleCastError from '../errors/handleCastError';
import handleDuplicateError from '../errors/handleDuplicateError';
import AppError from '../errors/AppError';
import config from '../config';
import { unlinkFiles } from '../utils/unLinkFile';

/** delete files uploaded by a request that failed */
const cleanupUploads = (req: Request) => {
  const files = req.files;
  if (!files) return;
  const list = Array.isArray(files) ? files : Object.values(files).flat();
  unlinkFiles(list.map((f) => (f as Express.Multer.File & { key?: string }).key ?? f.path));
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const globalErrorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  cleanupUploads(req);

  let statusCode = 500;
  let message = 'Something went wrong!';
  let errorSources: TErrorSources = [{ path: '', message }];

  if (error instanceof ZodError) {
    ({ statusCode, message, errorSources } = handleZodError(error));
  } else if (error?.name === 'ValidationError') {
    ({ statusCode, message, errorSources } = handleValidationError(error));
  } else if (error?.name === 'CastError') {
    ({ statusCode, message, errorSources } = handleCastError(error));
  } else if (error?.code === 11000) {
    ({ statusCode, message, errorSources } = handleDuplicateError(error));
  } else if (error instanceof AppError) {
    statusCode = error.statusCode;
    message = error.message;
    errorSources = [{ path: '', message }];
  } else if (error instanceof multer.MulterError) {
    statusCode = 400;
    message =
      error.code === 'LIMIT_FILE_SIZE'
        ? `File is too large (max ${Math.round(config.max_upload_bytes / 1024 / 1024)}MB)`
        : error.message;
    errorSources = [{ path: error.field ?? '', message }];
  } else if (error?.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON body';
    errorSources = [{ path: '', message }];
  } else if (error?.name === 'JsonWebTokenError' || error?.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Invalid or expired token';
    errorSources = [{ path: '', message }];
  } else if (error instanceof Error) {
    // unknown errors: never leak internals in production
    message = config.isProduction ? 'Something went wrong!' : error.message;
    errorSources = [{ path: '', message }];
  }

  if (statusCode >= 500) console.error(`[${req.method} ${req.originalUrl}]`, error);

  res.status(statusCode).json({
    success: false,
    message,
    statusCode,
    error: errorSources,
    stack: config.isProduction ? null : error?.stack,
  });
};

export default globalErrorHandler;
