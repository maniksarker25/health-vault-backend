import { NextFunction, Request, Response } from 'express';
import { AnyZodObject } from 'zod';
import catchAsync from '../utils/catchAsync';

/**
 * Validates { body, query, cookies } against a zod schema.
 * The parsed (coerced / stripped) body replaces req.body so unknown
 * fields never reach the services.
 */
const validateRequest = (schema: AnyZodObject) => {
  return catchAsync(async (req: Request, _res: Response, next: NextFunction) => {
    const parsed = await schema.parseAsync({
      body: req.body,
      query: req.query,
      cookies: req.cookies,
    });
    if (parsed.body !== undefined) req.body = parsed.body;
    next();
  });
};

export default validateRequest;
