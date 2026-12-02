/* eslint-disable no-console */
/* eslint-disable @typescript-eslint/no-explicit-any */
// with version 3 (same as kevo-backend)
import { HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { s3, BUCKET, toS3Key } from './s3Client';

/**
 * Deletes a file from S3.
 * Accepts the CloudFront URL stored for public files or the S3 key stored for private files.
 */
export const deleteFileFromS3 = async (fileUrl: string) => {
  const fileKey = toS3Key(fileUrl);
  try {
    // Check if the file exists in S3
    try {
      await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: fileKey }));
    } catch (err: any) {
      if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
        console.log(`File ${fileKey} does not exist in S3.`);
        return;
      }
      throw err;
    }

    // Delete the file
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: fileKey }));
    console.log(`Successfully deleted ${fileKey} from S3`);
  } catch (err: any) {
    if (err.name === 'NotFound') {
      console.error(`File ${fileKey} was not found in S3.`);
    } else {
      console.error('Error deleting file from S3:', err);
    }
  }
};
