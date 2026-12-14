import type { PaymentProviderAdapter, PaymentProviderName } from "../../infrastructure/payments.js";
import { decodeCursor, encodeCursor } from "../../shared/cursor.js";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "../../shared/errors.js";
import type { PageMeta } from "../../shared/response.js";
import type { UserRole } from "../auth/auth.models.js";
import type {
  ListingCategory,
  ListingCondition,
  ListingDoc,
  ListingModerationStatus,
  ListingStatus,
  OrderDoc,
  OrderStatus,
} from "./marketplace.models.js";
import { MarketplaceRepository } from "./marketplace.repository.js";
import type {
  CreateListingInput,
  CreateOrderInput,
  ListListingsQueryInput,
  ListOrdersQueryInput,
  PaymentWebhookPayloadInput,
  UpdateListingInput,
} from "./marketplace.schemas.js";

export interface ListingDto {
  id: string;
  sellerId: string;
  sellerDisplayName: string | null;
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
  createdAt: string;
  updatedAt: string;
}

export interface OrderDto {
  id: string;
  buyerId: string;
  sellerId: string;
  listingId: string;
  amountMinor: number;
  currency: "INR" | "USD";
  status: OrderStatus;
  paymentProvider: PaymentProviderName;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceExternalReaders {
  findSellerNamesByIds(userIds: string[]): Promise<Map<string, string>>;
  getBlockedPeerIds(userId: string): Promise<string[]>;
  isBlockedEitherWay(userA: string, userB: string): Promise<boolean>;
}

const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  created: ["payment_pending", "cancelled", "failed"],
  payment_pending: ["paid", "failed", "cancelled"],
  paid: ["fulfilment_pending", "refunded"],
  fulfilment_pending: ["completed", "refunded"],
  completed: [],
  cancelled: [],
  failed: [],
  refunded: [],
};

export function isValidOrderTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_ORDER_TRANSITIONS[from].includes(to);
}

function toListingDto(doc: ListingDoc, sellerDisplayName: string | null): ListingDto {
  return {
    id: doc._id.toString(),
    sellerId: doc.sellerId.toString(),
    sellerDisplayName,
    title: doc.title,
    description: doc.description,
    category: doc.category,
    condition: doc.condition,
    priceMinor: doc.priceMinor,
    currency: doc.currency,
    location: {
      city: doc.location.city,
      area: doc.location.area,
    },
    imageKeys: [...doc.imageKeys],
    status: doc.status,
    moderationStatus: doc.moderationStatus,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toOrderDto(doc: OrderDoc): OrderDto {
  return {
    id: doc._id.toString(),
    buyerId: doc.buyerId.toString(),
    sellerId: doc.sellerId.toString(),
    listingId: doc.listingId.toString(),
    amountMinor: doc.amountMinor,
    currency: doc.currency,
    status: doc.status,
    paymentProvider: doc.paymentProvider,
    providerOrderId: doc.providerOrderId,
    providerPaymentId: doc.providerPaymentId,
    idempotencyKey: doc.idempotencyKey,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  );
}

/**
 * Application service owning marketplace listings, enquiries, orders, signed webhooks, and reconciliation.
 */
export class MarketplaceService {
  constructor(
    private readonly repo: MarketplaceRepository,
    private readonly paymentProvider: PaymentProviderAdapter,
    private readonly external: MarketplaceExternalReaders,
  ) {}

  async createListing(sellerId: string, input: CreateListingInput): Promise<ListingDto> {
    const doc = await this.repo.createListing({
      sellerId,
      title: input.title,
      description: input.description,
      category: input.category,
      condition: input.condition,
      priceMinor: input.priceMinor,
      currency: input.currency,
      location: input.location,
      imageKeys: input.imageKeys ?? [],
    });

    const names = await this.external.findSellerNamesByIds([sellerId]);
    return toListingDto(doc, names.get(sellerId) ?? null);
  }

  async listListings(
    query: ListListingsQueryInput,
    viewerUserId?: string,
  ): Promise<{ items: ListingDto[]; page: PageMeta }> {
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const excludedSellerIds = viewerUserId
      ? await this.external.getBlockedPeerIds(viewerUserId)
      : undefined;

    const rawDocs = await this.repo.listActiveListings({
      category: query.category,
      condition: query.condition,
      city: query.city,
      minPriceMinor: query.minPriceMinor,
      maxPriceMinor: query.maxPriceMinor,
      sellerId: query.sellerId,
      q: query.q,
      excludedSellerIds,
      cursor: cursorPoint,
      limit: query.limit,
    });

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    const sellerIds = [...new Set(pageDocs.map((d) => d.sellerId.toString()))];
    const sellerNames = await this.external.findSellerNamesByIds(sellerIds);
    const items = pageDocs.map((d) =>
      toListingDto(d, sellerNames.get(d.sellerId.toString()) ?? null),
    );

    return {
      items,
      page: { nextCursor, hasMore },
    };
  }

  async getListingById(
    listingId: string,
    viewer?: { userId: string; role: UserRole },
  ): Promise<ListingDto> {
    const doc = await this.repo.findListingById(listingId);
    if (!doc) {
      throw new NotFoundError("Listing not found");
    }

    const isSeller = viewer?.userId === doc.sellerId.toString();
    const isAdmin = viewer?.role === "admin";
    if (
      (doc.moderationStatus !== "visible" || doc.status === "removed" || doc.status === "draft") &&
      !isSeller &&
      !isAdmin
    ) {
      throw new NotFoundError("Listing not found");
    }

    if (viewer && !isSeller) {
      const blocked = await this.external.isBlockedEitherWay(
        viewer.userId,
        doc.sellerId.toString(),
      );
      if (blocked) {
        throw new NotFoundError("Listing not found");
      }
    }

    const names = await this.external.findSellerNamesByIds([doc.sellerId.toString()]);
    return toListingDto(doc, names.get(doc.sellerId.toString()) ?? null);
  }

  async updateListing(
    listingId: string,
    actorId: string,
    input: UpdateListingInput,
  ): Promise<ListingDto> {
    const existing = await this.repo.findListingById(listingId);
    if (!existing || existing.status === "removed") {
      throw new NotFoundError("Listing not found");
    }
    if (existing.sellerId.toString() !== actorId) {
      throw new ForbiddenError("You can only edit your own listings");
    }
    if (existing.status === "sold" || existing.status === "reserved") {
      throw new ConflictError("Cannot edit a reserved or sold listing");
    }

    const updated = await this.repo.updateListingById(listingId, input);
    if (!updated) {
      throw new NotFoundError("Listing not found");
    }

    const names = await this.external.findSellerNamesByIds([actorId]);
    return toListingDto(updated, names.get(actorId) ?? null);
  }

  async archiveListing(listingId: string, actorId: string): Promise<ListingDto> {
    const existing = await this.repo.findListingById(listingId);
    if (!existing || existing.status === "removed") {
      throw new NotFoundError("Listing not found");
    }
    if (existing.sellerId.toString() !== actorId) {
      throw new ForbiddenError("You can only archive your own listings");
    }
    if (existing.status === "archived") {
      const names = await this.external.findSellerNamesByIds([actorId]);
      return toListingDto(existing, names.get(actorId) ?? null);
    }

    const archived = await this.repo.transitionListingStatus(
      listingId,
      ["draft", "active"],
      "archived",
    );
    if (!archived) {
      throw new ConflictError("Reserved or sold listings cannot be archived");
    }

    const names = await this.external.findSellerNamesByIds([actorId]);
    return toListingDto(archived, names.get(actorId) ?? null);
  }

  async createEnquiry(
    listingId: string,
    buyerId: string,
    message: string,
  ): Promise<{ id: string; listingId: string; sellerId: string; createdAt: string }> {
    const listing = await this.repo.findListingById(listingId);
    if (!listing || listing.status !== "active" || listing.moderationStatus !== "visible") {
      throw new NotFoundError("Active listing not found");
    }
    if (listing.sellerId.toString() === buyerId) {
      throw new ValidationError("Cannot enquire on your own listing");
    }

    const blocked = await this.external.isBlockedEitherWay(buyerId, listing.sellerId.toString());
    if (blocked) {
      throw new ForbiddenError("Cannot interact with a blocked user");
    }

    const enquiry = await this.repo.createEnquiry({
      listingId,
      buyerId,
      sellerId: listing.sellerId.toString(),
      message,
    });

    return {
      id: enquiry._id.toString(),
      listingId: enquiry.listingId.toString(),
      sellerId: enquiry.sellerId.toString(),
      createdAt: enquiry.createdAt.toISOString(),
    };
  }

  async createOrder(
    buyerId: string,
    input: CreateOrderInput,
    headerIdempotencyKey?: string,
  ): Promise<{ order: OrderDto; checkoutUrl: string | null; deduplicated: boolean }> {
    const idempotencyKey = headerIdempotencyKey?.trim() || input.idempotencyKey?.trim();
    if (!idempotencyKey || idempotencyKey.length < 8) {
      throw new ValidationError("An idempotency key (min 8 chars) is required to create an order");
    }

    const existingByKey = await this.repo.findOrderByIdempotencyKey(idempotencyKey);
    if (existingByKey) {
      if (existingByKey.buyerId.toString() !== buyerId) {
        throw new ForbiddenError("Idempotency key belongs to another user");
      }
      if (existingByKey.listingId.toString() !== input.listingId) {
        throw new ConflictError("Idempotency key was already used for another listing");
      }
      return {
        order: toOrderDto(existingByKey),
        checkoutUrl: existingByKey.providerOrderId
          ? `/sandbox-checkout/${existingByKey.providerOrderId}?orderId=${existingByKey._id.toString()}`
          : null,
        deduplicated: true,
      };
    }

    const listing = await this.repo.findListingById(input.listingId);
    if (!listing || listing.moderationStatus !== "visible" || listing.status === "removed") {
      throw new NotFoundError("Listing not found");
    }
    if (listing.sellerId.toString() === buyerId) {
      throw new ValidationError("You cannot place an order on your own listing");
    }

    const blocked = await this.external.isBlockedEitherWay(buyerId, listing.sellerId.toString());
    if (blocked) {
      throw new ForbiddenError("Cannot transact with a blocked user");
    }

    const reservedListing = await this.repo.transitionListingStatus(
      listing._id.toString(),
      ["active"],
      "reserved",
    );
    if (!reservedListing) {
      throw new ConflictError("Listing is no longer available for purchase");
    }

    let orderDoc: OrderDoc;
    try {
      orderDoc = await this.repo.createOrderRecord({
        buyerId,
        sellerId: listing.sellerId.toString(),
        listingId: listing._id.toString(),
        amountMinor: listing.priceMinor,
        currency: listing.currency,
        paymentProvider: this.paymentProvider.providerName,
        idempotencyKey,
      });
    } catch (err) {
      // Release reservation if order creation failed or raced on same idempotencyKey
      await this.repo.transitionListingStatus(listing._id.toString(), ["reserved"], "active");
      if (isMongoDuplicateKeyError(err)) {
        const retryExisting = await this.repo.findOrderByIdempotencyKey(idempotencyKey);
        if (retryExisting && retryExisting.buyerId.toString() === buyerId) {
          return {
            order: toOrderDto(retryExisting),
            checkoutUrl: null,
            deduplicated: true,
          };
        }
      }
      throw err;
    }

    try {
      const providerOrder = await this.paymentProvider.createOrder({
        orderId: orderDoc._id.toString(),
        amountMinor: orderDoc.amountMinor,
        currency: orderDoc.currency,
      });

      const pendingOrder = await this.repo.attachProviderOrder(
        orderDoc._id,
        providerOrder.providerOrderId,
      );
      return {
        order: toOrderDto(pendingOrder ?? orderDoc),
        checkoutUrl: providerOrder.checkoutUrl,
        deduplicated: false,
      };
    } catch (err) {
      await this.repo.transitionOrderStatus(orderDoc._id, ["created"], "failed");
      await this.repo.transitionListingStatus(listing._id.toString(), ["reserved"], "active");
      throw err;
    }
  }

  async listOrders(
    userId: string,
    query: ListOrdersQueryInput,
  ): Promise<{ items: OrderDto[]; page: PageMeta }> {
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rawDocs = await this.repo.listOrdersForUser({
      userId,
      role: query.role,
      cursor: cursorPoint,
      limit: query.limit,
    });

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    return {
      items: pageDocs.map((doc) => toOrderDto(doc)),
      page: { nextCursor, hasMore },
    };
  }

  async getOrderById(
    orderId: string,
    actor: { userId: string; role: UserRole },
  ): Promise<OrderDto> {
    const order = await this.repo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError("Order not found");
    }

    const isBuyer = order.buyerId.toString() === actor.userId;
    const isSeller = order.sellerId.toString() === actor.userId;
    if (!isBuyer && !isSeller && actor.role !== "admin") {
      throw new ForbiddenError("You do not have permission to view this order");
    }

    return toOrderDto(order);
  }

  async handlePaymentWebhook(
    provider: PaymentProviderName,
    rawBody: Buffer,
    signatureHeader: string | undefined,
    payload: PaymentWebhookPayloadInput,
  ): Promise<{ received: boolean; deduplicated: boolean; orderStatus?: OrderStatus }> {
    if (provider !== this.paymentProvider.providerName) {
      throw new ValidationError(`Unsupported payment provider: ${provider}`);
    }

    const validSignature = this.paymentProvider.verifyWebhookSignature(rawBody, signatureHeader);
    if (!validSignature) {
      throw new UnauthorizedError("Invalid payment webhook signature");
    }

    const inserted = await this.repo.recordWebhookEventIdempotent({
      provider,
      eventId: payload.eventId,
      eventType: payload.eventType,
      providerOrderId: payload.providerOrderId,
      providerPaymentId: payload.providerPaymentId,
    });

    if (!inserted) {
      return { received: true, deduplicated: true };
    }

    const order = await this.repo.findOrderByProviderOrderId(payload.providerOrderId);
    if (!order) {
      throw new NotFoundError("Order for providerOrderId not found");
    }

    if (payload.eventType === "payment.captured") {
      const updated = await this.applyPaymentSuccess(
        order,
        payload.providerPaymentId ?? `pay_${payload.eventId}`,
      );
      return { received: true, deduplicated: false, orderStatus: updated.status };
    }

    const updated = await this.applyPaymentFailure(order);
    return { received: true, deduplicated: false, orderStatus: updated.status };
  }

  async reconcileStaleOrders(
    staleMinutes = 15,
  ): Promise<{ checked: number; paid: number; failed: number; unchanged: number }> {
    const staleBefore = new Date(Date.now() - staleMinutes * 60 * 1000);
    const staleOrders = await this.repo.findStalePendingOrders(staleBefore);

    let paid = 0;
    let failed = 0;
    let unchanged = 0;

    for (const order of staleOrders) {
      if (!order.providerOrderId) {
        unchanged += 1;
        continue;
      }

      const providerStatus = await this.paymentProvider.fetchOrderStatus(order.providerOrderId);
      if (providerStatus === "paid") {
        await this.applyPaymentSuccess(order, `reconciled_${order.providerOrderId}`);
        paid += 1;
      } else if (providerStatus === "failed") {
        await this.applyPaymentFailure(order);
        failed += 1;
      } else {
        unchanged += 1;
      }
    }

    return {
      checked: staleOrders.length,
      paid,
      failed,
      unchanged,
    };
  }

  private async applyPaymentSuccess(order: OrderDoc, providerPaymentId: string): Promise<OrderDoc> {
    if (
      order.status === "paid" ||
      order.status === "fulfilment_pending" ||
      order.status === "completed"
    ) {
      return order;
    }

    const updated = await this.repo.transitionOrderStatus(
      order._id,
      ["created", "payment_pending"],
      "paid",
      providerPaymentId,
    );

    if (updated) {
      await this.repo.transitionListingStatus(
        order.listingId.toString(),
        ["reserved", "active"],
        "sold",
      );
      return updated;
    }
    return order;
  }

  private async applyPaymentFailure(order: OrderDoc): Promise<OrderDoc> {
    if (order.status === "failed" || order.status === "cancelled") {
      return order;
    }

    const updated = await this.repo.transitionOrderStatus(
      order._id,
      ["created", "payment_pending"],
      "failed",
    );

    if (updated) {
      await this.repo.transitionListingStatus(order.listingId.toString(), ["reserved"], "active");
      return updated;
    }
    return order;
  }
}
