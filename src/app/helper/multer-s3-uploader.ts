/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import multerS3 from 'multer-s3';
import crypto from 'crypto';
import { StatusCodes } from 'http-status-codes';
import AppError from '../errors/AppError';
import config from '../config';
import { s3, BUCKET } from './s3Client';

const IMAGE_MIMES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const DOC_MIMES = [...IMAGE_MIMES, 'application/pdf'];

type TFieldRule = {
  /** public = CloudFront URL stored in DB, private = S3 key stored, served only to owner/admin */
  visibility: 'public' | 'private';
  folder: string;
  mimes: string[];
  maxCount: number;
};

/**
 * Every accepted upload field and the S3 folder it goes to
 * (same idea as kevo-backend: one folder per fieldname under "uploads/").
 */
export const UPLOAD_FIELDS: Record<string, TFieldRule> = {
  profile_image: { visibility: 'public', folder: 'images/profile', mimes: IMAGE_MIMES, maxCount: 1 },
  article_image: { visibility: 'public', folder: 'images/article', mimes: IMAGE_MIMES, maxCount: 1 },
  identification_images: { visibility: 'private', folder: 'identification', mimes: DOC_MIMES, maxCount: 1 },
  insurance_Photo: { visibility: 'private', folder: 'insurance', mimes: DOC_MIMES, maxCount: 1 },
  document: { visibility: 'private', folder: 'documents', mimes: DOC_MIMES, maxCount: 5 },
  prescription_file: { visibility: 'private', folder: 'prescriptions', mimes: DOC_MIMES, maxCount: 1 },
};

const sanitize = (name: string) =>
  name
    .replace(/\s+/g, '_')
    .replace(/[^\w.-]+/g, '')
    .slice(-80);

/**
 * Setup file upload to AWS S3
 */
const storage = multerS3({
  s3,
  bucket: BUCKET,
  contentType: multerS3.AUTO_CONTENT_TYPE,
  // no ACL: the bucket blocks public access; public files are read through CloudFront
  key(req: Request, file, cb) {
    const rule = UPLOAD_FIELDS[file.fieldname];
    let uploadPath: string;
    let name: string;
    if (rule.visibility === 'public') {
      uploadPath = `uploads/public/${rule.folder}`;
      // Sanitize the filename just like kevo-backend
      name = `${Date.now()}-${sanitize(file.originalname)}`;
    } else {
      // private medical files: owner folder + random name (no patient data in the key)
      const owner = req.user?.id ? String(req.user.id) : '_tmp';
      uploadPath = `uploads/private/${owner}/${rule.folder}`;
      const ext = (file.originalname.match(/\.[a-z0-9]{1,5}$/i)?.[0] ?? '').toLowerCase();
      name = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
    }
    // Construct the full S3 key (path + filename)
    cb(null, `${uploadPath}/${name}`);
  },
});

const fileFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const rule = UPLOAD_FIELDS[file.fieldname];
  if (!rule) {
    return cb(new AppError(StatusCodes.BAD_REQUEST, `Unexpected file field "${file.fieldname}"`));
  }
  if (!rule.mimes.includes(file.mimetype)) {
    return cb(
      new AppError(StatusCodes.BAD_REQUEST, `Invalid file type for ${file.fieldname}. Allowed: ${rule.mimes.join(', ')}`),
    );
  }
  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.max_upload_bytes, files: 10 },
}).fields(Object.entries(UPLOAD_FIELDS).map(([name, r]) => ({ name, maxCount: r.maxCount })));

/** multer-s3 middleware + parses the JSON `data` field used by multipart requests */
export const uploadFile = () => (req: Request, res: Response, next: NextFunction) => {
  upload(req, res, (err: unknown) => {
    if (err) return next(err);
    if (typeof req.body?.data === 'string') {
      try {
        req.body = JSON.parse(req.body.data);
      } catch {
        return next(new AppError(StatusCodes.BAD_REQUEST, 'Field "data" must be valid JSON'));
      }
    }
    next();
  });
};

export const getCloudFrontUrl = (s3FilePath: string): string => `${config.aws.cloudfrontUrl}/${s3FilePath}`;

export type TS3File = Express.Multer.File & { key: string; location?: string };

/**
 * Value saved in the database for an uploaded file:
 *  - public  -> CloudFront URL (like kevo-backend)
 *  - private -> S3 key ("uploads/private/<userId>/...") served by /uploads/private/*
 */
export const toStoredPath = (f: Express.Multer.File) => {
  const file = f as TS3File;
  return file.key.startsWith('uploads/public/') ? getCloudFrontUrl(file.key) : file.key;
};

/** stored value for the first uploaded file of a field */
export const filePath = (req: Request, field: string): string | undefined => {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const f = files?.[field]?.[0];
  return f ? toStoredPath(f) : undefined;
};

export const filesOf = (req: Request, field: string): Express.Multer.File[] => {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  return files?.[field] ?? [];
};
