import {
  S3Client,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Upload } from "@aws-sdk/lib-storage";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import type { Readable } from "node:stream";

let s3Client: S3Client | null = null;

function getBucket(): string {
  const bucket = process.env.S3_BUCKET_NAME;
  if (!bucket) {
    throw new Error("S3_BUCKET_NAME environment variable is not set");
  }
  return bucket;
}

export function getS3Client(): S3Client {
  if (!s3Client) {
    const region = process.env.AWS_REGION;
    if (!region) {
      throw new Error("AWS_REGION environment variable is not set");
    }
    s3Client = new S3Client({ region });
  }
  return s3Client;
}

/**
 * Generate a presigned PUT URL for direct browser uploads.
 * Expires in 15 minutes.
 */
export async function generatePresignedUploadUrl(
  key: string,
  contentType: string,
): Promise<string> {
  const client = getS3Client();
  const command = new PutObjectCommand({
    Bucket: getBucket(),
    Key: key,
    ContentType: contentType,
  });

  return getSignedUrl(client, command, { expiresIn: 15 * 60 });
}

/**
 * Generate a presigned GET URL for file downloads.
 * Expires in 1 hour. Sets Content-Disposition to trigger a download with the given filename.
 */
export async function generatePresignedDownloadUrl(
  key: string,
  filename: string,
): Promise<string> {
  const client = getS3Client();
  const command = new GetObjectCommand({
    Bucket: getBucket(),
    Key: key,
    ResponseContentDisposition: `attachment; filename="${encodeURIComponent(filename)}"`,
  });

  return getSignedUrl(client, command, { expiresIn: 60 * 60 });
}

/**
 * Upload a readable stream to S3 using multipart upload.
 * Suitable for large files that should not be buffered in memory.
 */
export async function uploadStream(
  key: string,
  stream: Readable,
  contentType: string,
): Promise<void> {
  const client = getS3Client();
  const upload = new Upload({
    client,
    params: {
      Bucket: getBucket(),
      Key: key,
      Body: stream,
      ContentType: contentType,
    },
    queueSize: 4,
    partSize: 8 * 1024 * 1024, // 8 MB parts
    leavePartsOnError: false,
  });

  await upload.done();
}

/**
 * Download an S3 object as a readable stream.
 */
export async function downloadStream(key: string): Promise<Readable> {
  const client = getS3Client();
  const command = new GetObjectCommand({
    Bucket: getBucket(),
    Key: key,
  });

  const response = await client.send(command);
  if (!response.Body) {
    throw new Error(`Empty response body for S3 key: ${key}`);
  }

  return response.Body as Readable;
}

/**
 * Delete an object from S3.
 */
export async function deleteObject(key: string): Promise<void> {
  const client = getS3Client();
  const command = new DeleteObjectCommand({
    Bucket: getBucket(),
    Key: key,
  });

  await client.send(command);
}

/**
 * Get the size (in bytes) of an S3 object via HeadObject.
 * Returns 0 if ContentLength is not available.
 */
export async function getObjectSize(key: string): Promise<number> {
  const client = getS3Client();
  const command = new HeadObjectCommand({
    Bucket: getBucket(),
    Key: key,
  });

  const response = await client.send(command);
  return response.ContentLength ?? 0;
}
