/* eslint-disable no-console */
import fs from 'fs';
import path from 'path';
import { deleteFileFromS3 } from '../helper/deleteFromS3';
import { deleteS3Prefix, moveS3Object, toS3Key } from '../helper/s3Client';

const LOCAL_UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads');

/** files uploaded before the S3 migration live on local disk (uploads/images/...) */
const deleteLegacyLocal = (filePath: string) => {
  const full = path.resolve(process.cwd(), filePath);
  if (!full.startsWith(LOCAL_UPLOAD_ROOT + path.sep)) return;
  fs.promises.unlink(full).catch(() => undefined);
};

/**
 * Deletes an uploaded file (CloudFront URL or S3 key). Fire-and-forget:
 * a failed delete is logged and never breaks the request.
 */
const unlinkFile = (filePath?: string | null) => {
  if (!filePath) return;
  const key = toS3Key(filePath);
  if (!key.startsWith('uploads/')) {
    console.warn(`Refused to delete file outside uploads/: ${filePath}`);
    return;
  }
  deleteFileFromS3(filePath).catch((err) => console.error('S3 delete failed', err));
  if (!/^https?:\/\//.test(filePath)) deleteLegacyLocal(filePath);
};

export const unlinkFiles = (files: (string | undefined | null)[]) => files.forEach((f) => unlinkFile(f));

/** removes every private file of a user (GDPR erase) */
export const removeUserPrivateDir = async (userId: string) => {
  if (!/^[a-f\d]{24}$/i.test(userId)) return;
  await deleteS3Prefix(`uploads/private/${userId}/`);
};

/** moves a registration upload (uploads/private/_tmp/...) into the new user's folder */
export const moveToUserDir = async (tmpKey: string, userId: string, folder: string): Promise<string> => {
  const fileName = tmpKey.split('/').pop();
  return moveS3Object(tmpKey, `uploads/private/${userId}/${folder}/${fileName}`);
};

export default unlinkFile;
