import type { ObjectStorageAdapter, PresignUploadResult } from "../../infrastructure/storage.js";
import type { PresignUploadInput } from "./uploads.schemas.js";

/**
 * Application service issuing validated short-lived presigned upload URLs.
 */
export class UploadsService {
  constructor(private readonly storage: ObjectStorageAdapter) {}

  async createPresignedUpload(
    userId: string,
    input: PresignUploadInput,
  ): Promise<PresignUploadResult> {
    return this.storage.createPresignedUpload({
      userId,
      purpose: input.purpose,
      mimeType: input.mimeType,
      fileExtension: input.fileExtension,
      sizeBytes: input.sizeBytes,
    });
  }
}
