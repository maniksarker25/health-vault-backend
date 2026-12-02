/* eslint-disable no-console */
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { Response } from 'express';
import { Readable } from 'stream';
import { StatusCodes } from 'http-status-codes';
import AppError from '../errors/AppError';
import config from '../config';

/**
 * Configure and setup AWS S3 client (shared by uploads, downloads and deletes)
 */
export const s3 = new S3Client({
  region: config.aws.region,
  credentials: {
    accessKeyId: config.aws.accessKeyId,
    secretAccessKey: config.aws.secretAccessKey,
  },
  // only used for S3-compatible storage (MinIO / local tests)
  ...(config.aws.endpoint ? { endpoint: config.aws.endpoint, forcePathStyle: true } : {}),
});

export const BUCKET = config.aws.bucket;

/**
 * Accepts either a stored S3 key ("uploads/...") or a full CloudFront / S3 URL
 * and returns the object key.
 */
export const toS3Key = (fileUrlOrKey: string): string => {
  if (/^https?:\/\//i.test(fileUrlOrKey)) {
    const url = new URL(fileUrlOrKey);
    let key = decodeURIComponent(url.pathname.substring(1)); // remove leading '/'
    // path-style URLs (custom endpoint) start with the bucket name
    if (key.startsWith(`${BUCKET}/`)) key = key.slice(BUCKET.length + 1);
    return key;
  }
  return fileUrlOrKey.replace(/^\/+/, '');
};

/** streams a private object to the client (owner/admin checks happen before) */
export const streamS3Object = async (key: string, res: Response, cacheControl = 'private, max-age=300') => {
  try {
    const obj = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
    if (obj.ContentType) res.setHeader('Content-Type', obj.ContentType);
    if (obj.ContentLength !== undefined) res.setHeader('Content-Length', String(obj.ContentLength));
    res.setHeader('Cache-Control', cacheControl);
    const body = obj.Body as Readable;
    body.on('error', (e) => {
      console.error('S3 stream error', e);
      res.destroy(e);
    });
    body.pipe(res);
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name === 'NoSuchKey' || name === 'NotFound') {
      throw new AppError(StatusCodes.NOT_FOUND, 'File not found');
    }
    throw err;
  }
};

/** moves an object (used to move registration uploads into the new user's folder) */
export const moveS3Object = async (fromKey: string, toKey: string) => {
  await s3.send(
    new CopyObjectCommand({
      Bucket: BUCKET,
      CopySource: `${BUCKET}/${fromKey.split('/').map(encodeURIComponent).join('/')}`,
      Key: toKey,
    }),
  );
  await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: fromKey }));
  return toKey;
};

/** deletes every object under a prefix (e.g. all private files of a user) */
export const deleteS3Prefix = async (prefix: string) => {
  let token: string | undefined;
  do {
    const list = await s3.send(
      new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token }),
    );
    const objects = (list.Contents ?? []).filter((o) => o.Key).map((o) => ({ Key: o.Key! }));
    if (objects.length) {
      await s3.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: objects, Quiet: true } }));
    }
    token = list.IsTruncated ? list.NextContinuationToken : undefined;
  } while (token);
};
