import mongoose, { Schema, type Document, type Types } from "mongoose";

export type AccommodationListingType = "room" | "shared_room" | "looking_for_roommate";
export type AccommodationPosterRole = "owner" | "broker" | "roommate_seeker";
export type AccommodationStatus = "active" | "paused" | "rented" | "removed";
export type AccommodationModerationStatus = "pending" | "visible" | "hidden" | "removed";

export interface GeoPoint {
  type: "Point";
  coordinates: [number, number];
}

export interface AccommodationListingDoc extends Document {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  posterRole: AccommodationPosterRole;
  listingType: AccommodationListingType;
  title: string;
  description: string;
  rentMinor: number;
  depositMinor: number;
  currency: "INR" | "USD";
  city: string;
  area: string;
  exactAddress: string;
  geo?: GeoPoint;
  availableFrom: Date;
  occupancy: number;
  amenities: string[];
  imageKeys: string[];
  status: AccommodationStatus;
  moderationStatus: AccommodationModerationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const geoPointSchema = new Schema<GeoPoint>(
  {
    type: {
      type: String,
      enum: ["Point"],
      required: true,
    },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (coords: number[]) =>
          coords.length === 2 &&
          coords[0]! >= -180 &&
          coords[0]! <= 180 &&
          coords[1]! >= -90 &&
          coords[1]! <= 90,
        message: "geo.coordinates must be [longitude, latitude]",
      },
    },
  },
  { _id: false },
);

const accommodationListingSchema = new Schema<AccommodationListingDoc>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    posterRole: {
      type: String,
      enum: ["owner", "broker", "roommate_seeker"],
      default: "owner",
    },
    listingType: {
      type: String,
      enum: ["room", "shared_room", "looking_for_roommate"],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 140,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 4000,
    },
    rentMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "rentMinor must be an integer",
      },
    },
    depositMinor: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "depositMinor must be an integer",
      },
    },
    currency: {
      type: String,
      enum: ["INR", "USD"],
      default: "INR",
    },
    city: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 80,
    },
    area: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    exactAddress: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
    geo: {
      type: geoPointSchema,
      required: false,
    },
    availableFrom: {
      type: Date,
      required: true,
    },
    occupancy: {
      type: Number,
      required: true,
      min: 1,
      max: 10,
      validate: {
        validator: Number.isInteger,
        message: "occupancy must be an integer",
      },
    },
    amenities: {
      type: [String],
      default: [],
    },
    imageKeys: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ["active", "paused", "rented", "removed"],
      default: "active",
    },
    moderationStatus: {
      type: String,
      enum: ["pending", "visible", "hidden", "removed"],
      default: "visible",
    },
  },
  {
    collection: "accommodationListings",
    timestamps: true,
  },
);

accommodationListingSchema.index({
  status: 1,
  moderationStatus: 1,
  city: 1,
  rentMinor: 1,
  availableFrom: 1,
});
accommodationListingSchema.index({ status: 1, moderationStatus: 1, createdAt: -1, _id: -1 });
accommodationListingSchema.index({ ownerId: 1, createdAt: -1, _id: -1 });
accommodationListingSchema.index({ geo: "2dsphere" }, { sparse: true });

export const AccommodationListingModel = mongoose.model<AccommodationListingDoc>(
  "AccommodationListing",
  accommodationListingSchema,
);

export interface AccommodationEnquiryDoc extends Document {
  _id: Types.ObjectId;
  listingId: Types.ObjectId;
  enquirerId: Types.ObjectId;
  ownerId: Types.ObjectId;
  moveInDate: Date | null;
  message: string;
  createdAt: Date;
  updatedAt: Date;
}

const accommodationEnquirySchema = new Schema<AccommodationEnquiryDoc>(
  {
    listingId: {
      type: Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
      index: true,
    },
    enquirerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    moveInDate: {
      type: Date,
      default: null,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 1000,
    },
  },
  {
    collection: "accommodationEnquiries",
    timestamps: true,
  },
);

export const AccommodationEnquiryModel = mongoose.model<AccommodationEnquiryDoc>(
  "AccommodationEnquiry",
  accommodationEnquirySchema,
);
