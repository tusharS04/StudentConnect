import { Types } from "mongoose";
import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .refine((val) => Types.ObjectId.isValid(val), "Invalid identifier format");

const categorySchema = z.enum([
  "books",
  "electronics",
  "furniture",
  "cycles",
  "notes",
  "essentials",
  "other",
]);

const conditionSchema = z.enum(["new", "like_new", "good", "fair"]);

export const marketplaceIdParamSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const createListingSchema = z
  .object({
    title: z.string().trim().min(3).max(140),
    description: z.string().trim().min(10).max(4000),
    category: categorySchema,
    condition: conditionSchema,
    priceMinor: z.number().int().min(0).max(100_000_000),
    currency: z.enum(["INR", "USD"]).default("INR"),
    location: z
      .object({
        city: z.string().trim().min(2).max(80),
        area: z.string().trim().max(120).optional(),
      })
      .strict(),
    imageKeys: z.array(z.string().trim().min(1).max(256)).max(6).optional(),
  })
  .strict();

export const updateListingSchema = z
  .object({
    title: z.string().trim().min(3).max(140).optional(),
    description: z.string().trim().min(10).max(4000).optional(),
    category: categorySchema.optional(),
    condition: conditionSchema.optional(),
    priceMinor: z.number().int().min(0).max(100_000_000).optional(),
    location: z
      .object({
        city: z.string().trim().min(2).max(80),
        area: z.string().trim().max(120).optional(),
      })
      .strict()
      .optional(),
    imageKeys: z.array(z.string().trim().min(1).max(256)).max(6).optional(),
  })
  .strict();

export const listListingsQuerySchema = z
  .object({
    category: categorySchema.optional(),
    condition: conditionSchema.optional(),
    city: z.string().trim().min(1).max(80).optional(),
    minPriceMinor: z.coerce.number().int().min(0).optional(),
    maxPriceMinor: z.coerce.number().int().min(0).optional(),
    sellerId: objectIdSchema.optional(),
    q: z.string().trim().min(1).max(120).optional(),
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const createListingEnquirySchema = z
  .object({
    message: z.string().trim().min(5).max(1000),
  })
  .strict();

export const createOrderSchema = z
  .object({
    listingId: objectIdSchema,
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  })
  .strict();

export const listOrdersQuerySchema = z
  .object({
    role: z.enum(["buyer", "seller"]).default("buyer"),
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const webhookProviderParamSchema = z
  .object({
    provider: z.enum(["sandbox", "razorpay", "stripe"]),
  })
  .strict();

export const paymentWebhookPayloadSchema = z
  .object({
    eventId: z.string().trim().min(1).max(128),
    eventType: z.enum(["payment.captured", "payment.failed"]),
    providerOrderId: z.string().trim().min(1).max(128),
    providerPaymentId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const reconcileOrdersSchema = z
  .object({
    staleMinutes: z.number().int().min(1).max(10080).default(15),
  })
  .strict();

export type CreateListingInput = z.infer<typeof createListingSchema>;
export type UpdateListingInput = z.infer<typeof updateListingSchema>;
export type ListListingsQueryInput = z.infer<typeof listListingsQuerySchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ListOrdersQueryInput = z.infer<typeof listOrdersQuerySchema>;
export type PaymentWebhookPayloadInput = z.infer<typeof paymentWebhookPayloadSchema>;
