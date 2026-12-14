import { Router, type NextFunction, type Request, type Response } from "express";
import type { CacheAdapter } from "../../infrastructure/cache.js";
import { sendSuccess } from "../../shared/response.js";

const METADATA_CACHE_KEY = "sc:v1:metadata";
const METADATA_CACHE_TTL_SECONDS = 600;

export interface PlatformMetadata {
  appName: string;
  apiVersion: string;
  postTypes: string[];
  postCommentMaxLength: number;
  marketplaceCategories: string[];
  marketplaceConditions: string[];
  accommodationTypes: string[];
  accommodationAmenities: string[];
  verificationStatuses: string[];
  supportedCurrencies: string[];
  uploadPurposes: string[];
}

const STATIC_METADATA: PlatformMetadata = {
  appName: "StudentConnect",
  apiVersion: "v1",
  postTypes: ["experience", "guide", "question", "resource", "opportunity"],
  postCommentMaxLength: 2000,
  marketplaceCategories: [
    "books",
    "electronics",
    "furniture",
    "cycles",
    "notes",
    "essentials",
    "other",
  ],
  marketplaceConditions: ["new", "like_new", "good", "fair"],
  accommodationTypes: ["room", "shared_room", "looking_for_roommate"],
  accommodationAmenities: [
    "wifi",
    "ac",
    "furnished",
    "laundry",
    "meals",
    "parking",
    "security",
    "attached_bath",
  ],
  verificationStatuses: ["unverified", "pending", "verified", "rejected"],
  supportedCurrencies: ["INR", "USD"],
  uploadPurposes: [
    "avatar",
    "post_attachment",
    "listing_image",
    "accommodation_image",
    "verification_doc",
    "report_evidence",
  ],
};

/**
 * Creates public cached metadata routes mounted at /api/v1/metadata.
 */
export function createMetadataRouter(cache: CacheAdapter): Router {
  const router = Router();

  router.get("/", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const cached = await cache.getJson<PlatformMetadata>(METADATA_CACHE_KEY);
      if (cached) {
        res.setHeader("X-Cache", "HIT");
        sendSuccess(res, { metadata: cached });
        return;
      }

      await cache.setJson(METADATA_CACHE_KEY, STATIC_METADATA, METADATA_CACHE_TTL_SECONDS);
      res.setHeader("X-Cache", "MISS");
      sendSuccess(res, { metadata: STATIC_METADATA });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
