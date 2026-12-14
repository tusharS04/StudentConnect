import { Types, type FilterQuery } from "mongoose";
import type { PaymentProviderName } from "../../infrastructure/payments.js";
import type { CursorPoint } from "../../shared/cursor.js";
import {
  ListingEnquiryModel,
  ListingModel,
  OrderModel,
  PaymentWebhookEventModel,
  type ListingCategory,
  type ListingCondition,
  type ListingDoc,
  type ListingEnquiryDoc,
  type ListingStatus,
  type OrderDoc,
  type OrderStatus,
} from "./marketplace.models.js";
import type { UpdateListingInput } from "./marketplace.schemas.js";

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  );
}

export interface ListListingsFilter {
  category?: ListingCategory;
  condition?: ListingCondition;
  city?: string;
  minPriceMinor?: number;
  maxPriceMinor?: number;
  sellerId?: string;
  q?: string;
  excludedSellerIds?: string[];
  cursor?: CursorPoint;
  limit: number;
}

/**
 * Persistence repository for marketplace listings, enquiries, orders, and webhook events.
 */
export class MarketplaceRepository {
  async createListing(input: {
    sellerId: string;
    title: string;
    description: string;
    category: ListingCategory;
    condition: ListingCondition;
    priceMinor: number;
    currency: "INR" | "USD";
    location: { city: string; area?: string };
    imageKeys: string[];
  }): Promise<ListingDoc> {
    return ListingModel.create({
      sellerId: new Types.ObjectId(input.sellerId),
      title: input.title,
      description: input.description,
      category: input.category,
      condition: input.condition,
      priceMinor: input.priceMinor,
      currency: input.currency,
      location: {
        city: input.location.city,
        area: input.location.area ?? "",
      },
      imageKeys: input.imageKeys,
    });
  }

  async findListingById(listingId: string): Promise<ListingDoc | null> {
    if (!Types.ObjectId.isValid(listingId)) {
      return null;
    }
    return ListingModel.findById(listingId).exec();
  }

  async updateListingById(
    listingId: string,
    input: UpdateListingInput,
  ): Promise<ListingDoc | null> {
    const updateSet: Record<string, unknown> = {};
    if (input.title !== undefined) updateSet.title = input.title;
    if (input.description !== undefined) updateSet.description = input.description;
    if (input.category !== undefined) updateSet.category = input.category;
    if (input.condition !== undefined) updateSet.condition = input.condition;
    if (input.priceMinor !== undefined) updateSet.priceMinor = input.priceMinor;
    if (input.location !== undefined) {
      updateSet["location.city"] = input.location.city;
      if (input.location.area !== undefined) {
        updateSet["location.area"] = input.location.area;
      }
    }
    if (input.imageKeys !== undefined) updateSet.imageKeys = input.imageKeys;

    return ListingModel.findByIdAndUpdate(
      listingId,
      { $set: updateSet },
      { new: true, runValidators: true },
    ).exec();
  }

  async transitionListingStatus(
    listingId: string,
    expectedStatuses: ListingStatus[],
    nextStatus: ListingStatus,
  ): Promise<ListingDoc | null> {
    return ListingModel.findOneAndUpdate(
      { _id: new Types.ObjectId(listingId), status: { $in: expectedStatuses } },
      { $set: { status: nextStatus } },
      { new: true },
    ).exec();
  }

  async listActiveListings(filter: ListListingsFilter): Promise<ListingDoc[]> {
    const query: FilterQuery<ListingDoc> = {
      status: "active",
      moderationStatus: "visible",
    };

    if (filter.category) query.category = filter.category;
    if (filter.condition) query.condition = filter.condition;
    if (filter.city) {
      query["location.city"] = new RegExp(`^${escapeRegex(filter.city)}$`, "i");
    }
    if (filter.minPriceMinor !== undefined || filter.maxPriceMinor !== undefined) {
      const priceQuery: Record<string, number> = {};
      if (filter.minPriceMinor !== undefined) priceQuery.$gte = filter.minPriceMinor;
      if (filter.maxPriceMinor !== undefined) priceQuery.$lte = filter.maxPriceMinor;
      query.priceMinor = priceQuery;
    }
    if (filter.sellerId && Types.ObjectId.isValid(filter.sellerId)) {
      query.sellerId = new Types.ObjectId(filter.sellerId);
    }
    if (filter.excludedSellerIds && filter.excludedSellerIds.length > 0) {
      const excludedObjIds = filter.excludedSellerIds
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));
      if (excludedObjIds.length > 0) {
        if (query.sellerId instanceof Types.ObjectId) {
          if (excludedObjIds.some((ex) => ex.equals(query.sellerId as Types.ObjectId))) {
            return [];
          }
        } else {
          query.sellerId = { $nin: excludedObjIds };
        }
      }
    }
    if (filter.q) {
      query.$text = { $search: filter.q };
    }
    if (filter.cursor) {
      query.$or = [
        { createdAt: { $lt: filter.cursor.createdAt } },
        { createdAt: filter.cursor.createdAt, _id: { $lt: filter.cursor.id } },
      ];
    }

    return ListingModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(filter.limit + 1)
      .exec();
  }

  async createEnquiry(input: {
    listingId: string;
    buyerId: string;
    sellerId: string;
    message: string;
  }): Promise<ListingEnquiryDoc> {
    return ListingEnquiryModel.create({
      listingId: new Types.ObjectId(input.listingId),
      buyerId: new Types.ObjectId(input.buyerId),
      sellerId: new Types.ObjectId(input.sellerId),
      message: input.message,
    });
  }

  async findOrderById(orderId: string): Promise<OrderDoc | null> {
    if (!Types.ObjectId.isValid(orderId)) {
      return null;
    }
    return OrderModel.findById(orderId).exec();
  }

  async listOrdersForUser(input: {
    userId: string;
    role: "buyer" | "seller";
    cursor?: CursorPoint;
    limit: number;
  }): Promise<OrderDoc[]> {
    const userObjId = new Types.ObjectId(input.userId);
    const query: FilterQuery<OrderDoc> =
      input.role === "seller" ? { sellerId: userObjId } : { buyerId: userObjId };

    if (input.cursor) {
      query.$or = [
        { createdAt: { $lt: input.cursor.createdAt } },
        { createdAt: input.cursor.createdAt, _id: { $lt: input.cursor.id } },
      ];
    }

    return OrderModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(input.limit + 1)
      .exec();
  }

  async findOrderByIdempotencyKey(idempotencyKey: string): Promise<OrderDoc | null> {
    return OrderModel.findOne({ idempotencyKey }).exec();
  }

  async findOrderByProviderOrderId(providerOrderId: string): Promise<OrderDoc | null> {
    return OrderModel.findOne({ providerOrderId }).exec();
  }

  async createOrderRecord(input: {
    buyerId: string;
    sellerId: string;
    listingId: string;
    amountMinor: number;
    currency: "INR" | "USD";
    paymentProvider: PaymentProviderName;
    idempotencyKey: string;
  }): Promise<OrderDoc> {
    return OrderModel.create({
      buyerId: new Types.ObjectId(input.buyerId),
      sellerId: new Types.ObjectId(input.sellerId),
      listingId: new Types.ObjectId(input.listingId),
      amountMinor: input.amountMinor,
      currency: input.currency,
      status: "created",
      paymentProvider: input.paymentProvider,
      idempotencyKey: input.idempotencyKey,
    });
  }

  async attachProviderOrder(
    orderId: Types.ObjectId,
    providerOrderId: string,
  ): Promise<OrderDoc | null> {
    return OrderModel.findOneAndUpdate(
      { _id: orderId, status: "created" },
      { $set: { status: "payment_pending", providerOrderId } },
      { new: true },
    ).exec();
  }

  async transitionOrderStatus(
    orderId: Types.ObjectId,
    expectedStatuses: OrderStatus[],
    nextStatus: OrderStatus,
    providerPaymentId?: string,
  ): Promise<OrderDoc | null> {
    const updateSet: Record<string, unknown> = { status: nextStatus };
    if (providerPaymentId !== undefined) {
      updateSet.providerPaymentId = providerPaymentId;
    }
    return OrderModel.findOneAndUpdate(
      { _id: orderId, status: { $in: expectedStatuses } },
      { $set: updateSet },
      { new: true },
    ).exec();
  }

  async recordWebhookEventIdempotent(input: {
    provider: PaymentProviderName;
    eventId: string;
    eventType: string;
    providerOrderId: string;
    providerPaymentId?: string;
  }): Promise<boolean> {
    try {
      await PaymentWebhookEventModel.create({
        provider: input.provider,
        eventId: input.eventId,
        eventType: input.eventType,
        providerOrderId: input.providerOrderId,
        providerPaymentId: input.providerPaymentId ?? null,
      });
      return true;
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        return false;
      }
      throw err;
    }
  }

  async findStalePendingOrders(staleBefore: Date): Promise<OrderDoc[]> {
    return OrderModel.find({
      status: "payment_pending",
      createdAt: { $lte: staleBefore },
      providerOrderId: { $ne: null },
    }).exec();
  }
}
