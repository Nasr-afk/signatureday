import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

let s3Client = null;
let s3ClientRegion = null;

const getS3Config = () => {
  const region = String(process.env.AWS_REGION || '').trim();
  const bucket = String(process.env.S3_BUCKET_NAME || 'signatureday').trim();
  const accessKeyId = String(process.env.AWS_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(process.env.AWS_SECRET_ACCESS_KEY || '').trim();

  return {
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
  };
};

const getS3Client = () => {
  const { region, accessKeyId, secretAccessKey } = getS3Config();

  if (s3Client && s3ClientRegion === region) return s3Client;
  if (!region || !accessKeyId || !secretAccessKey) {
    throw new Error('AWS S3 env is not fully configured');
  }

  s3Client = new S3Client({
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
  s3ClientRegion = region;

  return s3Client;
};

const sanitizeSegment = (value) =>
  String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9/_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-/]+|[-/]+$/g, '');

export const buildMemberPhotoKey = ({ groupId, originalName }) => {
  const extMatch = String(originalName || '').match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
  const safeGroupId = sanitizeSegment(groupId) || 'group';
  const timestamp = Date.now();
  const random = Math.random().toString(36).slice(2, 10);
  return `groups/${safeGroupId}/members/${timestamp}-${random}.${ext}`;
};

export const buildCenterVariantKey = ({ orderId, variantId, ext = 'png', gridType }) => {
  const safeOrderId = sanitizeSegment(orderId) || 'order';
  const safeVariantId = sanitizeSegment(variantId) || 'variant';
  const safeGrid = gridType ? sanitizeSegment(gridType) : '';
  const folder = safeGrid ? `center-variants/${safeOrderId}/${safeGrid}` : `center-variants/${safeOrderId}`;
  return `${folder}/${safeVariantId}.${String(ext || 'png').replace(/^\./, '')}`;
};

export const getPublicS3Url = (key) => {
  const { bucket, region } = getS3Config();
  const encodedKey = String(key)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `https://${bucket}.s3.${region}.amazonaws.com/${encodedKey}`;
};

export const uploadBufferToS3 = async ({
  key,
  buffer,
  contentType,
  cacheControl = 'public, max-age=31536000, immutable',
}) => {
  const { bucket } = getS3Config();
  const client = getS3Client();
  await client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentType: contentType,
    CacheControl: cacheControl,
  }));

  return {
    bucket,
    key,
    url: getPublicS3Url(key),
  };
};
