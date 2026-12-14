import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { computeWebhookSignature, SandboxPaymentProvider } from "../src/infrastructure/payments.js";
import { InMemoryAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import {
  ListingEnquiryModel,
  ListingModel,
  OrderModel,
  PaymentWebhookEventModel,
} from "../src/modules/marketplace/marketplace.models.js";
import { BlockModel } from "../src/modules/moderation/moderation.models.js";
import { StudentProfileModel } from "../src/modules/users/users.models.js";

describe("Phase 6 — Marketplace, orders, webhooks & reconciliation", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const paymentProvider = new SandboxPaymentProvider(env.PAYMENT_WEBHOOK_SECRET);
  const app = createApp({ authMailer: mailer, paymentProvider });

  async function registerUser(
    email: string,
    displayName: string,
    role: "student" | "admin" = "student",
  ) {
    const res = await request(app).post("/api/v1/auth/register").send({
      email,
      password: "Password123!",
      displayName,
    });
    expect(res.status).toBe(201);
    const userId = res.body.data.user.id as string;

    if (role === "admin") {
      await UserModel.findByIdAndUpdate(userId, { $set: { role: "admin" } });
      const loginRes = await request(app).post("/api/v1/auth/login").send({
        email,
        password: "Password123!",
      });
      return { token: loginRes.body.data.accessToken as string, userId };
    }
    return { token: res.body.data.accessToken as string, userId };
  }

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      UserModel.syncIndexes(),
      RefreshSessionModel.syncIndexes(),
      ActionTokenModel.syncIndexes(),
      StudentProfileModel.syncIndexes(),
      ListingModel.syncIndexes(),
      ListingEnquiryModel.syncIndexes(),
      OrderModel.syncIndexes(),
      PaymentWebhookEventModel.syncIndexes(),
      BlockModel.syncIndexes(),
    ]);
  }, 60_000);

  afterEach(async () => {
    mailer.clear();
    await Promise.all([
      UserModel.deleteMany({}),
      RefreshSessionModel.deleteMany({}),
      ActionTokenModel.deleteMany({}),
      StudentProfileModel.deleteMany({}),
      ListingModel.deleteMany({}),
      ListingEnquiryModel.deleteMany({}),
      OrderModel.deleteMany({}),
      PaymentWebhookEventModel.deleteMany({}),
      BlockModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("enforces listing validation, ownership, filtering, enquiries, and archive flow", async () => {
    const seller = await registerUser("seller6@uni.edu", "Seller");
    const buyer = await registerUser("buyer6@uni.edu", "Buyer");

    // Rejects floating-point priceMinor
    const floatPrice = await request(app)
      .post("/api/v1/listings")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({
        title: "Used Calculator",
        description: "Casio scientific calculator in good working order.",
        category: "electronics",
        condition: "good",
        priceMinor: 499.99,
        location: { city: "Pune" },
      });
    expect(floatPrice.status).toBe(400);

    const created = await request(app)
      .post("/api/v1/listings")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({
        title: "Casio FX-991EX Calculator",
        description: "Casio scientific calculator used for 2 semesters, includes cover.",
        category: "electronics",
        condition: "like_new",
        priceMinor: 75000,
        currency: "INR",
        location: { city: "Pune", area: "Shivajinagar" },
      });
    expect(created.status).toBe(201);
    const listingId = created.body.data.listing.id as string;

    // Non-seller cannot edit or archive
    const buyerEdit = await request(app)
      .patch(`/api/v1/listings/${listingId}`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ priceMinor: 100 });
    expect(buyerEdit.status).toBe(403);

    const buyerArchive = await request(app)
      .post(`/api/v1/listings/${listingId}/archive`)
      .set("Authorization", `Bearer ${buyer.token}`);
    expect(buyerArchive.status).toBe(403);

    // Search/filter finds listing
    const searchRes = await request(app).get(
      "/api/v1/listings?category=electronics&city=pune&q=Casio",
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);

    // Buyer sends enquiry
    const enquiryRes = await request(app)
      .post(`/api/v1/listings/${listingId}/enquiries`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ message: "Can I pick this up near the main gate tomorrow?" });
    expect(enquiryRes.status).toBe(201);

    // Seller archives listing -> no longer returned in active feed
    const archiveRes = await request(app)
      .post(`/api/v1/listings/${listingId}/archive`)
      .set("Authorization", `Bearer ${seller.token}`);
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.listing.status).toBe("archived");

    const afterArchive = await request(app).get("/api/v1/listings");
    expect(afterArchive.body.data).toHaveLength(0);
  });

  it("enforces order idempotency, reservation concurrency, authorization, and rejects client-marked paid state", async () => {
    const seller = await registerUser("ord-seller@uni.edu", "Seller");
    const buyer1 = await registerUser("ord-buyer1@uni.edu", "Buyer 1");
    const buyer2 = await registerUser("ord-buyer2@uni.edu", "Buyer 2");

    const listingRes = await request(app)
      .post("/api/v1/listings")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({
        title: "Dorm Study Lamp",
        description: "Adjustable LED study desk lamp with USB power cable.",
        category: "essentials",
        condition: "good",
        priceMinor: 45000,
        location: { city: "Delhi" },
      });
    const listingId = listingRes.body.data.listing.id as string;

    // Client cannot pass status: "paid" or tamper with amountMinor
    const clientPaidAttempt = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer1.token}`)
      .send({
        listingId,
        idempotencyKey: "order-key-tamper-1",
        status: "paid",
      });
    expect(clientPaidAttempt.status).toBe(400);

    // Buyer 1 creates order idempotently
    const order1 = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer1.token}`)
      .set("Idempotency-Key", "buyer1-order-key-001")
      .send({ listingId });
    expect(order1.status).toBe(201);
    expect(order1.body.data.order.status).toBe("payment_pending");
    expect(order1.body.data.order.amountMinor).toBe(45000);
    const orderId = order1.body.data.order.id as string;

    // Replaying same idempotencyKey returns existing order without duplicating
    const order1Replay = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer1.token}`)
      .set("Idempotency-Key", "buyer1-order-key-001")
      .send({ listingId });
    expect(order1Replay.status).toBe(200);
    expect(order1Replay.body.data.deduplicated).toBe(true);
    expect(order1Replay.body.data.order.id).toBe(orderId);

    // Second buyer cannot order already-reserved listing
    const buyer2Order = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer2.token}`)
      .set("Idempotency-Key", "buyer2-order-key-002")
      .send({ listingId });
    expect(buyer2Order.status).toBe(409);

    // Buyer 2 cannot view Buyer 1's order
    const buyer2View = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set("Authorization", `Bearer ${buyer2.token}`);
    expect(buyer2View.status).toBe(403);

    // Buyer 1 and Seller can view order
    const sellerView = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set("Authorization", `Bearer ${seller.token}`);
    expect(sellerView.status).toBe(200);
  });

  it("verifies webhook signatures and processes duplicate payment webhooks safely", async () => {
    const seller = await registerUser("wh-seller@uni.edu", "Seller");
    const buyer = await registerUser("wh-buyer@uni.edu", "Buyer");

    const listingRes = await request(app)
      .post("/api/v1/listings")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({
        title: "Road Bicycle",
        description: "Well-maintained geared campus bicycle with helmet.",
        category: "cycles",
        condition: "good",
        priceMinor: 350000,
        location: { city: "Chennai" },
      });
    const listingId = listingRes.body.data.listing.id as string;

    const orderRes = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ listingId, idempotencyKey: "wh-order-key-001" });
    const orderId = orderRes.body.data.order.id as string;
    const providerOrderId = orderRes.body.data.order.providerOrderId as string;

    const webhookPayload = {
      eventId: "evt_sbx_001",
      eventType: "payment.captured",
      providerOrderId,
      providerPaymentId: "pay_sbx_999",
    };
    const rawBody = JSON.stringify(webhookPayload);

    // Unsigned / forged webhook rejected
    const forged = await request(app)
      .post("/api/v1/payments/webhook/sandbox")
      .set("Content-Type", "application/json")
      .set("x-webhook-signature", "forged-signature")
      .send(rawBody);
    expect(forged.status).toBe(401);

    const stillPending = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set("Authorization", `Bearer ${buyer.token}`);
    expect(stillPending.body.data.order.status).toBe("payment_pending");

    // Valid signed webhook marks order paid and listing sold
    const signature = computeWebhookSignature(rawBody, env.PAYMENT_WEBHOOK_SECRET);
    const validWebhook = await request(app)
      .post("/api/v1/payments/webhook/sandbox")
      .set("Content-Type", "application/json")
      .set("x-webhook-signature", signature)
      .send(rawBody);
    expect(validWebhook.status).toBe(200);
    expect(validWebhook.body.data).toEqual({
      received: true,
      deduplicated: false,
      orderStatus: "paid",
    });

    // Duplicate webhook with same eventId is idempotent and safe
    const dupWebhook = await request(app)
      .post("/api/v1/payments/webhook/sandbox")
      .set("Content-Type", "application/json")
      .set("x-webhook-signature", signature)
      .send(rawBody);
    expect(dupWebhook.status).toBe(200);
    expect(dupWebhook.body.data).toEqual({
      received: true,
      deduplicated: true,
    });
    expect(await PaymentWebhookEventModel.countDocuments({ eventId: "evt_sbx_001" })).toBe(1);

    const paidOrder = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set("Authorization", `Bearer ${buyer.token}`);
    expect(paidOrder.body.data.order.status).toBe("paid");

    const soldListing = await ListingModel.findById(listingId).exec();
    expect(soldListing?.status).toBe("sold");
  });

  it("reconciles stale pending payments with provider status and restricts reconcile to admins", async () => {
    const seller = await registerUser("rec-seller@uni.edu", "Seller");
    const buyer = await registerUser("rec-buyer@uni.edu", "Buyer");
    const admin = await registerUser("rec-admin@uni.edu", "Admin", "admin");

    const l1 = await request(app)
      .post("/api/v1/listings")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({
        title: "Stale Paid Item",
        description: "Item whose webhook was missed and should reconcile to paid.",
        category: "books",
        condition: "new",
        priceMinor: 30000,
        location: { city: "Delhi" },
      });
    const l2 = await request(app)
      .post("/api/v1/listings")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({
        title: "Stale Failed Item",
        description: "Item whose payment failed and should release back to active.",
        category: "books",
        condition: "good",
        priceMinor: 25000,
        location: { city: "Delhi" },
      });

    const o1 = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ listingId: l1.body.data.listing.id, idempotencyKey: "stale-order-key-1" });
    const o2 = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ listingId: l2.body.data.listing.id, idempotencyKey: "stale-order-key-2" });

    // Backdate orders to simulate stale pending payments (> 15 mins old)
    const oldDate = new Date(Date.now() - 30 * 60 * 1000);
    await OrderModel.collection.updateMany(
      {
        _id: {
          $in: [
            new mongoose.Types.ObjectId(o1.body.data.order.id as string),
            new mongoose.Types.ObjectId(o2.body.data.order.id as string),
          ],
        },
      },
      { $set: { createdAt: oldDate } },
    );

    paymentProvider.setProviderOrderStatus(o1.body.data.order.providerOrderId, "paid");
    paymentProvider.setProviderOrderStatus(o2.body.data.order.providerOrderId, "failed");

    // Non-admin cannot trigger reconciliation
    const studentReconcile = await request(app)
      .post("/api/v1/orders/reconcile")
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ staleMinutes: 15 });
    expect(studentReconcile.status).toBe(403);

    // Admin reconciles stale orders
    const adminReconcile = await request(app)
      .post("/api/v1/orders/reconcile")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ staleMinutes: 15 });
    expect(adminReconcile.status).toBe(200);
    expect(adminReconcile.body.data).toEqual({
      checked: 2,
      paid: 1,
      failed: 1,
      unchanged: 0,
    });

    const updatedO1 = await OrderModel.findById(o1.body.data.order.id).exec();
    const updatedO2 = await OrderModel.findById(o2.body.data.order.id).exec();
    const updatedL1 = await ListingModel.findById(l1.body.data.listing.id).exec();
    const updatedL2 = await ListingModel.findById(l2.body.data.listing.id).exec();

    expect(updatedO1?.status).toBe("paid");
    expect(updatedL1?.status).toBe("sold");
    expect(updatedO2?.status).toBe("failed");
    expect(updatedL2?.status).toBe("active");
  });
});
