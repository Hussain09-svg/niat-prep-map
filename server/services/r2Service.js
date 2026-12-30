import crypto from 'node:crypto';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../config.js';

let s3Client = null;

export function isR2Configured() {
  return Boolean(
    config.r2.accountId &&
      config.r2.accessKeyId &&
      config.r2.secretAccessKey &&
      config.r2.bucketName &&
      config.r2.publicUrl
  );
}

function getR2Client() {
  if (s3Client) return s3Client;
  s3Client = new S3Client({
    region: 'auto',
    endpoint: `https://${config.r2.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.r2.accessKeyId,
      secretAccessKey: config.r2.secretAccessKey,
    },
  });
  return s3Client;
}

/**
 * Creates a short-lived S3-compatible presigned PUT URL for direct browser-to-R2 upload.
 * Keeps free-tier server egress/CPU at zero while enforcing image compression & size caps.
 */
export async function createR2PresignedUpload({
  originalFilename,
  contentType,
  fileSizeBytes,
  semesterId = 3,
  folder = 'community',
}) {
  if (!isR2Configured()) {
    return { mode: 'local' };
  }

  const isImage = String(contentType || '').startsWith('image/');
  const maxBytes = isImage ? 1.5 * 1024 * 1024 : 12 * 1024 * 1024;
  if (fileSizeBytes && Number(fileSizeBytes) > maxBytes) {
    throw new Error(
      isImage
        ? 'Compressed image exceeds 1.5 MB limit. Please compress below 400 KB.'
        : 'File exceeds 12 MB free-tier upload limit.'
    );
  }

  const ext = path.extname(originalFilename || '').replace(/[^a-zA-Z0-9.]/g, '') || (isImage ? '.webp' : '.pdf');
  const safeBase = path
    .basename(originalFilename || 'upload', ext)
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 40);
  const cleanFolder = folder === 'ocr-scans' ? 'ocr-scans' : 'community';
  const key = `${cleanFolder}/sem-${Number(semesterId) || 3}/${Date.now()}-${crypto.randomBytes(5).toString('hex')}-${safeBase}${ext}`;

  const command = new PutObjectCommand({
    Bucket: config.r2.bucketName,
    Key: key,
    ContentType: contentType || 'application/octet-stream',
  });

  const uploadUrl = await getSignedUrl(getR2Client(), command, { expiresIn: 300 });
  const publicUrl = `${config.r2.publicUrl}/${key}`;

  return {
    mode: 'r2',
    uploadUrl,
    publicUrl,
    key,
    headers: {
      'Content-Type': contentType || 'application/octet-stream',
    },
  };
}
