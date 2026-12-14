import { z } from "zod";

export const presignUploadSchema = z
  .object({
    purpose: z.enum([
      "avatar",
      "post_attachment",
      "listing_image",
      "accommodation_image",
      "verification_doc",
      "report_evidence",
    ]),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
    fileExtension: z.string().trim().min(2).max(10),
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(10 * 1024 * 1024),
  })
  .strict();

export type PresignUploadInput = z.infer<typeof presignUploadSchema>;
