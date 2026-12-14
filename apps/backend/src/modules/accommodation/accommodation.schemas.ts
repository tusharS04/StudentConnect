import { Types } from "mongoose";
import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .refine((val) => Types.ObjectId.isValid(val), "Invalid accommodation ID");

const listingTypeSchema = z.enum(["room", "shared_room", "looking_for_roommate"]);
const posterRoleSchema = z.enum(["owner", "broker", "roommate_seeker"]);

const amenitySchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .transform((val) => val.toLowerCase());

const geoSchema = z
  .object({
    longitude: z.number().min(-180).max(180),
    latitude: z.number().min(-90).max(90),
  })
  .strict();

export const accommodationIdParamSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const createAccommodationSchema = z
  .object({
    posterRole: posterRoleSchema.default("owner"),
    listingType: listingTypeSchema,
    title: z.string().trim().min(3).max(140),
    description: z.string().trim().min(10).max(4000),
    rentMinor: z.number().int().min(0).max(100_000_000),
    depositMinor: z.number().int().min(0).max(100_000_000).default(0),
    currency: z.enum(["INR", "USD"]).default("INR"),
    city: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .transform((val) => val.toLowerCase()),
    area: z.string().trim().min(2).max(120),
    exactAddress: z.string().trim().max(300).optional(),
    geo: geoSchema.optional(),
    availableFrom: z.coerce.date(),
    occupancy: z.number().int().min(1).max(10),
    amenities: z
      .array(amenitySchema)
      .max(20)
      .transform((items) => [...new Set(items)])
      .optional(),
    imageKeys: z.array(z.string().trim().min(1).max(256)).max(8).optional(),
  })
  .strict();

export const updateAccommodationSchema = z
  .object({
    posterRole: posterRoleSchema.optional(),
    listingType: listingTypeSchema.optional(),
    title: z.string().trim().min(3).max(140).optional(),
    description: z.string().trim().min(10).max(4000).optional(),
    rentMinor: z.number().int().min(0).max(100_000_000).optional(),
    depositMinor: z.number().int().min(0).max(100_000_000).optional(),
    city: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .transform((val) => val.toLowerCase())
      .optional(),
    area: z.string().trim().min(2).max(120).optional(),
    exactAddress: z.string().trim().max(300).optional(),
    availableFrom: z.coerce.date().optional(),
    occupancy: z.number().int().min(1).max(10).optional(),
    amenities: z
      .array(amenitySchema)
      .max(20)
      .transform((items) => [...new Set(items)])
      .optional(),
    imageKeys: z.array(z.string().trim().min(1).max(256)).max(8).optional(),
    status: z.enum(["active", "paused", "rented"]).optional(),
  })
  .strict();

export const listAccommodationQuerySchema = z
  .object({
    city: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .transform((val) => val.toLowerCase())
      .optional(),
    area: z.string().trim().min(1).max(120).optional(),
    listingType: listingTypeSchema.optional(),
    posterRole: posterRoleSchema.optional(),
    minRentMinor: z.coerce.number().int().min(0).optional(),
    maxRentMinor: z.coerce.number().int().min(0).optional(),
    availableBy: z.coerce.date().optional(),
    occupancy: z.coerce.number().int().min(1).max(10).optional(),
    amenity: amenitySchema.optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().min(0.1).max(100).optional(),
    cursor: z.string().trim().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict()
  .superRefine((val, ctx) => {
    if ((val.lat === undefined) !== (val.lng === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Both lat and lng must be provided together for radius search",
        path: [val.lat === undefined ? "lat" : "lng"],
      });
    }
    if (val.radiusKm !== undefined && (val.lat === undefined || val.lng === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "lat and lng are required when radiusKm is specified",
        path: ["radiusKm"],
      });
    }
  });

export const createAccommodationEnquirySchema = z
  .object({
    moveInDate: z.coerce.date().optional(),
    message: z.string().trim().min(5).max(1000),
  })
  .strict();

export type CreateAccommodationInput = z.infer<typeof createAccommodationSchema>;
export type UpdateAccommodationInput = z.infer<typeof updateAccommodationSchema>;
export type ListAccommodationQueryInput = z.infer<typeof listAccommodationQuerySchema>;
export type CreateAccommodationEnquiryInput = z.infer<typeof createAccommodationEnquirySchema>;
