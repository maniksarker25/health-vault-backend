import { NextFunction, Request, Response } from 'express';

/**
 * Removes keys that start with "$" or contain "." from body, query and params
 * to prevent MongoDB operator injection (e.g. ?email[$ne]=x).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const clean = (value: any, depth = 0): any => {
  if (depth > 20 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  if (value instanceof Date) return value;
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete value[key];
    } else {
      value[key] = clean(value[key], depth + 1);
    }
  }
  return value;
};

const sanitize = (req: Request, _res: Response, next: NextFunction) => {
  if (req.body) clean(req.body);
  if (req.query) clean(req.query);
  if (req.params) clean(req.params);
  next();
};

export default sanitize;
