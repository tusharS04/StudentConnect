import { createHash, createHmac, randomUUID } from "node:crypto";
import { env } from "../config/env.js";
import { ValidationError } from "../shared/errors.js";

export type UploadPurpose =
  | "avatar"
  | "post_attachment"
  | "listing_image"
  | "accommodation_image"
  | "verification_doc"
  | "report_evidence";

export type AllowedMimeType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

const MIME_TO_EXT: Record<AllowedMimeType, readonly string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "application/pdf": ["pdf"],
};

const PURPOSE_POLICY: Record<
  UploadPurpose,
  { allowedMimes: readonly AllowedMimeType[]; isPrivate: boolean; maxBytes: number }
> = {
  avatar: {
    allowedMimes: ["image/jpeg", "image/png", "image/webp"],
    isPrivate: false,
    maxBytes: 5 * 1024 * 1024,
  },
  listing_image: {
    allowedMimes: ["image/jpeg", "image/png", "image/webp"],
    isPrivate: false,
    maxBytes: 5 * 1024 * 1024,
  },
  accommodation_image: {
    allowedMimes: ["image/jpeg", "image/png", "image/webp"],
    isPrivate: false,
    maxBytes: 5 * 1024 * 1024,
  },
  post_attachment: {
    allowedMimes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    isPrivate: false,
    maxBytes: 10 * 1024 * 1024,
  },
  verification_doc: {
    allowedMimes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    isPrivate: true,
    maxBytes: 10 * 1024 * 1024,
  },
  report_evidence: {
    allowedMimes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    isPrivate: true,
    maxBytes: 10 * 1024 * 1024,
  },
};

export interface PresignUploadResult {
  uploadUrl: string;
  method: "PUT";
  objectKey: string;
  publicUrl: string | null;
  visibility: "public" | "private";
  expiresInSeconds: number;
  requiredHeaders: {
    "Content-Type": string;
  };
}

export interface ObjectStorageAdapter {
  createPresignedUpload(input: {
    userId: string;
    purpose: UploadPurpose;
    mimeType: AllowedMimeType;
    fileExtension: string;
    sizeBytes: number;
  }): Promise<PresignUploadResult>;
}

/**
 * Validates upload MIME type, extension consistency, and file size against security policy.
 */
export function validateUploadPolicy(input: {
  purpose: UploadPurpose;
  mimeType: AllowedMimeType;
  fileExtension: string;
  sizeBytes: number;
}): { isPrivate: boolean; normalizedExt: string } {
  const policy = PURPOSE_POLICY[input.purpose];
  if (!policy.allowedMimes.includes(input.mimeType)) {
    throw new ValidationError(`MIME type ${input.mimeType} is not allowed for ${input.purpose}`);
  }

  const cleanExt = input.fileExtension.replace(/^\./, "").toLowerCase();
  const validExts = MIME_TO_EXT[input.mimeType];
  if (!validExts.includes(cleanExt)) {
    throw new ValidationError(
      `File extension .${cleanExt} does not match MIME type ${input.mimeType}`,
    );
  }

  if (input.sizeBytes <= 0 || input.sizeBytes > policy.maxBytes) {
    throw new ValidationError(
      `File size must be between 1 byte and ${policy.maxBytes} bytes for ${input.purpose}`,
    );
  }

  return {
    isPrivate: policy.isPrivate,
    normalizedExt: validExts[0]!,
  };
}

/**
 * Verifies actual file magic bytes against declared MIME type.
 */
export function validateFileMagicBytes(buffer: Buffer, mimeType: AllowedMimeType): boolean {
  if (buffer.length < 5) {
    return false;
  }
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mimeType === "application/pdf") {
    return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  return false;
}

/**
 * Generates a random, collision-resistant storage key; never trusts user filenames.
 */
export function generateStorageKey(
  purpose: UploadPurpose,
  userId: string,
  ext: string,
  isPrivate: boolean,
): string {
  const prefix = isPrivate ? "private" : "public";
  return `${prefix}/${purpose}/${userId}/${randomUUID()}.${ext}`;
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: string): string {
  return createHash("sha256").update(data, "utf8").digest("hex");
}

/**
 * S3-compatible presigned PUT URL generator using AWS SigV4 (works with S3, R2, MinIO).
 */
export class S3PresignedStorageAdapter implements ObjectStorageAdapter {
  constructor(
    private readonly config: {
      bucket: string;
      region: string;
      endpoint: string;
      accessKeyId: string;
      secretAccessKey: string;
      publicBaseUrl?: string;
    },
  ) {}

  async createPresignedUpload(input: {
    userId: string;
    purpose: UploadPurpose;
    mimeType: AllowedMimeType;
    fileExtension: string;
    sizeBytes: number;
  }): Promise<PresignUploadResult> {
    const { isPrivate, normalizedExt } = validateUploadPolicy(input);
    const objectKey = generateStorageKey(input.purpose, input.userId, normalizedExt, isPrivate);
    const expiresInSeconds = 300;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const credentialScope = `${dateStamp}/${this.config.region}/s3/aws4_request`;

    const endpointUrl = new URL(this.config.endpoint);
    const host = endpointUrl.host;
    const canonicalUri = `/${this.config.bucket}/${objectKey
      .split("/")
      .map((s) => encodeURIComponent(s))
      .join("/")}`;

    const queryParams = new URLSearchParams({
      "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
      "X-Amz-Credential": `${this.config.accessKeyId}/${credentialScope}`,
      "X-Amz-Date": amzDate,
      "X-Amz-Expires": String(expiresInSeconds),
      "X-Amz-SignedHeaders": "content-type;host",
    });
    const sortedEntries = [...queryParams.entries()].sort(([a], [b]) => a.localeCompare(b));
    const canonicalQueryString = sortedEntries
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&");

    const canonicalHeaders = `content-type:${input.mimeType}\nhost:${host}\n`;
    const canonicalRequest = [
      "PUT",
      canonicalUri,
      canonicalQueryString,
      canonicalHeaders,
      "content-type;host",
      "UNSIGNED-PAYLOAD",
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = hmacSha256(`AWS4${this.config.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, this.config.region);
    const kService = hmacSha256(kRegion, "s3");
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

    const uploadUrl = `${endpointUrl.origin}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
    const publicUrl =
      !isPrivate && this.config.publicBaseUrl
        ? `${this.config.publicBaseUrl.replace(/\/$/, "")}/${objectKey}`
        : null;

    return {
      uploadUrl,
      method: "PUT",
      objectKey,
      publicUrl,
      visibility: isPrivate ? "private" : "public",
      expiresInSeconds,
      requiredHeaders: {
        "Content-Type": input.mimeType,
      },
    };
  }
}

/**
 * Local/dev presigned upload stub when S3 credentials are not configured.
 */
export class LocalSignedUploadAdapter implements ObjectStorageAdapter {
  constructor(private readonly signingSecret: string) {}

  async createPresignedUpload(input: {
    userId: string;
    purpose: UploadPurpose;
    mimeType: AllowedMimeType;
    fileExtension: string;
    sizeBytes: number;
  }): Promise<PresignUploadResult> {
    const { isPrivate, normalizedExt } = validateUploadPolicy(input);
    const objectKey = generateStorageKey(input.purpose, input.userId, normalizedExt, isPrivate);
    const expiresInSeconds = 300;
    const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const sig = createHmac("sha256", this.signingSecret)
      .update(`${objectKey}:${input.mimeType}:${expiresAt}`)
      .digest("hex");

    return {
      uploadUrl: `/sandbox-uploads/${encodeURIComponent(objectKey)}?expires=${expiresAt}&sig=${sig}`,
      method: "PUT",
      objectKey,
      publicUrl: isPrivate ? null : `/sandbox-cdn/${objectKey}`,
      visibility: isPrivate ? "private" : "public",
      expiresInSeconds,
      requiredHeaders: {
        "Content-Type": input.mimeType,
      },
    };
  }
}

/**
 * Selects S3-compatible presigned storage when configured, otherwise local signed upload stub.
 */
export function createDefaultStorageAdapter(): ObjectStorageAdapter {
  if (
    env.STORAGE_BUCKET &&
    env.STORAGE_ENDPOINT &&
    env.STORAGE_ACCESS_KEY_ID &&
    env.STORAGE_SECRET_ACCESS_KEY
  ) {
    return new S3PresignedStorageAdapter({
      bucket: env.STORAGE_BUCKET,
      region: env.STORAGE_REGION,
      endpoint: env.STORAGE_ENDPOINT,
      accessKeyId: env.STORAGE_ACCESS_KEY_ID,
      secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
      publicBaseUrl: env.STORAGE_PUBLIC_BASE_URL,
    });
  }
  return new LocalSignedUploadAdapter(env.JWT_ACCESS_SECRET);
}
