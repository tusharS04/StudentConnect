import mongoose, { Schema, type Document, type Types } from "mongoose";
import type { PaymentProviderName } from "../../infrastructure/payments.js";

export type ListingCategory =
  "books" | "electronics" | "furniture" | "cycles" | "notes" | "essentials" | "other";

export type ListingCondition = "new" | "like_new" | "good" | "fair";
export type ListingStatus = "draft" | "active" | "reserved" | "sold" | "archived" | "removed";
export type ListingModerationStatus = "pending" | "visible" | "hidden" | "removed";

export interface ListingDoc extends Document {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  title: string;
  description: string;
  category: ListingCategory;
  condition: ListingCondition;
  priceMinor: number;
  currency: "INR" | "USD";
  location: {
    city: string;
    area: string;
  };
  imageKeys: string[];
  status: ListingStatus;
  moderationStatus: ListingModerationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const listingSchema = new Schema<ListingDoc>(
  {
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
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
    category: {
      type: String,
      enum: ["books", "electronics", "furniture", "cycles", "notes", "essentials", "other"],
      required: true,
    },
    condition: {
      type: String,
      enum: ["new", "like_new", "good", "fair"],
      required: true,
    },
    priceMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "priceMinor must be an integer in smallest currency unit",
      },
    },
    currency: {
      type: String,
      enum: ["INR", "USD"],
      default: "INR",
    },
    location: {
      city: {
        type: String,
        required: true,
        trim: true,
        maxlength: 80,
      },
      area: {
        type: String,
        default: "",
        trim: true,
        maxlength: 120,
      },
    },
    imageKeys: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ["draft", "active", "reserved", "sold", "archived", "removed"],
      default: "active",
    },
    moderationStatus: {
      type: String,
      enum: ["pending", "visible", "hidden", "removed"],
      default: "visible",
    },
  },
  {
    collection: "listings",
    timestamps: true,
  },
);

listingSchema.index({ status: 1, moderationStatus: 1, createdAt: -1, _id: -1 });
listingSchema.index({ status: 1, moderationStatus: 1, category: 1, createdAt: -1, _id: -1 });
listingSchema.index({ sellerId: 1, createdAt: -1, _id: -1 });
listingSchema.index({ title: "text", description: "text" });

export const ListingModel = mongoose.model<ListingDoc>("Listing", listingSchema);

export interface ListingEnquiryDoc extends Document {
  _id: Types.ObjectId;
  listingId: Types.ObjectId;
  buyerId: Types.ObjectId;
  sellerId: Types.ObjectId;
  message: string;
  createdAt: Date;
  updatedAt: Date;
}

const listingEnquirySchema = new Schema<ListingEnquiryDoc>(
  {
    listingId: {
      type: Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
      index: true,
    },
    buyerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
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
    collection: "listingEnquiries",
    timestamps: true,
  },
);

export const ListingEnquiryModel = mongoose.model<ListingEnquiryDoc>(
  "ListingEnquiry",
  listingEnquirySchema,
);

export type OrderStatus =
  | "created"
  | "payment_pending"
  | "paid"
  | "fulfilment_pending"
  | "completed"
  | "cancelled"
  | "failed"
  | "refunded";

export interface OrderDoc extends Document {
  _id: Types.ObjectId;
  buyerId: Types.ObjectId;
  sellerId: Types.ObjectId;
  listingId: Types.ObjectId;
  amountMinor: number;
  currency: "INR" | "USD";
  status: OrderStatus;
  paymentProvider: PaymentProviderName;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const orderSchema = new Schema<OrderDoc>(
  {
    buyerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    listingId: {
      type: Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "amountMinor must be an integer",
      },
    },
    currency: {
      type: String,
      enum: ["INR", "USD"],
      required: true,
    },
    status: {
      type: String,
      enum: [
        "created",
        "payment_pending",
        "paid",
        "fulfilment_pending",
        "completed",
        "cancelled",
        "failed",
        "refunded",
      ],
      default: "created",
    },
    paymentProvider: {
      type: String,
      enum: ["sandbox", "razorpay", "stripe"],
      default: "sandbox",
    },
    providerOrderId: {
      type: String,
      default: null,
    },
    providerPaymentId: {
      type: String,
      default: null,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
    },
  },
  {
    collection: "orders",
    timestamps: true,
  },
);

orderSchema.index({ buyerId: 1, createdAt: -1, _id: -1 });
orderSchema.index({ sellerId: 1, createdAt: -1, _id: -1 });
orderSchema.index({ status: 1, createdAt: 1 });
orderSchema.index(
  { providerOrderId: 1 },
  { unique: true, partialFilterExpression: { providerOrderId: { $type: "string" } } },
);
orderSchema.index(
  { providerPaymentId: 1 },
  { unique: true, partialFilterExpression: { providerPaymentId: { $type: "string" } } },
);

export const OrderModel = mongoose.model<OrderDoc>("Order", orderSchema);

export interface PaymentWebhookEventDoc extends Document {
  _id: Types.ObjectId;
  provider: PaymentProviderName;
  eventId: string;
  eventType: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  processedAt: Date;
}

const paymentWebhookEventSchema = new Schema<PaymentWebhookEventDoc>(
  {
    provider: {
      type: String,
      enum: ["sandbox", "razorpay", "stripe"],
      required: true,
    },
    eventId: {
      type: String,
      required: true,
    },
    eventType: {
      type: String,
      required: true,
    },
    providerOrderId: {
      type: String,
      required: true,
    },
    providerPaymentId: {
      type: String,
      default: null,
    },
    processedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    collection: "paymentWebhookEvents",
    timestamps: false,
  },
);

paymentWebhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

export const PaymentWebhookEventModel = mongoose.model<PaymentWebhookEventDoc>(
  "PaymentWebhookEvent",
  paymentWebhookEventSchema,
);
