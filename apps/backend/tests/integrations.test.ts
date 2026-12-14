import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import {
  computeWebhookSignature,
  RazorpayPaymentProvider,
  StripePaymentProvider,
} from "../src/infrastructure/payments.js";
import {
  S3PresignedStorageAdapter,
  validateFileMagicBytes,
} from "../src/infrastructure/storage.js";
import { RedisRateLimitStore } from "../src/middleware/rateLimit.js";
import { InMemoryAuthMailer, ResendAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import { NotificationsRepository } from "../src/modules/notifications/notifications.repository.js";
import { NotificationsService } from "../src/modules/notifications/notifications.service.js";
import { StudentProfileModel } from "../src/modules/users/users.models.js";
import { processBackgroundJob } from "../src/workers/jobProcessor.js";

describe("Priority 1 Integrations (IMP-01 .. IMP-05)", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const app = createApp({ authMailer: mailer });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([UserModel.syncIndexes(), StudentProfileModel.syncIndexes()]);
  }, 60_000);

  afterEach(async () => {
    mailer.clear();
    await Promise.all([
      UserModel.deleteMany({}),
      RefreshSessionModel.deleteMany({}),
      ActionTokenModel.deleteMany({}),
      StudentProfileModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("IMP-01: ResendAuthMailer sends formatted verification/reset links and throws on provider failure", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "em_1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("Upstream error", { status: 502 }));

    const resend = new ResendAuthMailer(
      "re_test_key",
      "StudentConnect <noreply@studentconnect.edu>",
      "https://app.studentconnect.edu",
      fetchMock,
    );

    await resend.sendVerificationEmail("student@uni.edu", "tok_verify_123");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(String(init?.body)).text).toContain(
      "https://app.studentconnect.edu/verify-email?token=tok_verify_123",
    );

    await expect(resend.sendPasswordResetEmail("student@uni.edu", "tok_reset")).rejects.toThrow(
      /Resend API failed \(502\)/,
    );
  });

  it("IMP-02: Razorpay and Stripe adapters create orders, verify signatures, and map statuses", async () => {
    const rzpFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "order_Rzp123" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "paid" }), { status: 200 }));

    const razorpay = new RazorpayPaymentProvider("rzp_key", "rzp_secret", "rzp_wh_sec", rzpFetch);
    const rzpOrder = await razorpay.createOrder({
      orderId: "o1",
      amountMinor: 50000,
      currency: "INR",
    });
    expect(rzpOrder.providerOrderId).toBe("order_Rzp123");
    expect(await razorpay.fetchOrderStatus("order_Rzp123")).toBe("paid");

    const rzpBody = Buffer.from(JSON.stringify({ event: "order.paid" }), "utf8");
    const rzpSig = computeWebhookSignature(rzpBody, "rzp_wh_sec");
    expect(razorpay.verifyWebhookSignature(rzpBody, rzpSig)).toBe(true);
    expect(razorpay.verifyWebhookSignature(rzpBody, "bad-sig")).toBe(false);

    const stripeFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "pi_123" }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "succeeded" }), { status: 200 }),
      );

    const stripe = new StripePaymentProvider("sk_test_123", "whsec_stripe", stripeFetch);
    const stripeOrder = await stripe.createOrder({
      orderId: "o2",
      amountMinor: 1500,
      currency: "USD",
    });
    expect(stripeOrder.providerOrderId).toBe("pi_123");
    expect(await stripe.fetchOrderStatus("pi_123")).toBe("paid");

    const stripeBody = Buffer.from('{"id":"evt_1"}', "utf8");
    const nowSec = Math.floor(Date.now() / 1000);
    const stripeSig = computeWebhookSignature(
      `${nowSec}.${stripeBody.toString("utf8")}`,
      "whsec_stripe",
    );
    expect(stripe.verifyWebhookSignature(stripeBody, `t=${nowSec},v1=${stripeSig}`)).toBe(true);

    // Expired timestamp (> 300s) rejected
    const staleSec = nowSec - 600;
    const staleSig = computeWebhookSignature(
      `${staleSec}.${stripeBody.toString("utf8")}`,
      "whsec_stripe",
    );
    expect(stripe.verifyWebhookSignature(stripeBody, `t=${staleSec},v1=${staleSig}`)).toBe(false);
  });

  it("IMP-03: issues policy-validated presigned uploads, S3 SigV4 URLs, and validates magic bytes", async () => {
    const unauth = await request(app).post("/api/v1/uploads/presign").send({
      purpose: "avatar",
      mimeType: "image/png",
      fileExtension: "png",
      sizeBytes: 1024,
    });
    expect(unauth.status).toBe(401);

    const reg = await request(app).post("/api/v1/auth/register").send({
      email: "upload@uni.edu",
      password: "Password123!",
      displayName: "Uploader",
    });
    const token = reg.body.data.accessToken as string;

    // Avatar rejects PDF
    const badMime = await request(app)
      .post("/api/v1/uploads/presign")
      .set("Authorization", `Bearer ${token}`)
      .send({
        purpose: "avatar",
        mimeType: "application/pdf",
        fileExtension: "pdf",
        sizeBytes: 1024,
      });
    expect(badMime.status).toBe(400);

    // Extension mismatch rejected
    const badExt = await request(app)
      .post("/api/v1/uploads/presign")
      .set("Authorization", `Bearer ${token}`)
      .send({
        purpose: "avatar",
        mimeType: "image/png",
        fileExtension: "jpg",
        sizeBytes: 1024,
      });
    expect(badExt.status).toBe(400);

    // Private verification doc gets private/ key and null publicUrl
    const verDoc = await request(app)
      .post("/api/v1/uploads/presign")
      .set("Authorization", `Bearer ${token}`)
      .send({
        purpose: "verification_doc",
        mimeType: "application/pdf",
        fileExtension: "pdf",
        sizeBytes: 50000,
      });
    expect(verDoc.status).toBe(201);
    expect(verDoc.body.data.upload.visibility).toBe("private");
    expect(verDoc.body.data.upload.publicUrl).toBeNull();
    expect(verDoc.body.data.upload.objectKey).toMatch(/^private\/verification_doc\//);

    // S3 SigV4 presigner produces AWS4-HMAC-SHA256 URL
    const s3 = new S3PresignedStorageAdapter({
      bucket: "studentconnect-media",
      region: "ap-south-1",
      endpoint: "https://s3.ap-south-1.amazonaws.com",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret-key-example",
      publicBaseUrl: "https://cdn.studentconnect.edu",
    });
    const presigned = await s3.createPresignedUpload({
      userId: reg.body.data.user.id,
      purpose: "listing_image",
      mimeType: "image/png",
      fileExtension: "png",
      sizeBytes: 2048,
    });
    expect(presigned.uploadUrl).toContain("X-Amz-Algorithm=AWS4-HMAC-SHA256");
    expect(presigned.uploadUrl).toContain("X-Amz-Signature=");
    expect(presigned.publicUrl).toMatch(
      /^https:\/\/cdn\.studentconnect\.edu\/public\/listing_image\//,
    );

    // Magic byte verification
    expect(
      validateFileMagicBytes(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        "image/png",
      ),
    ).toBe(true);
    expect(validateFileMagicBytes(Buffer.from("%PDF-1.7"), "application/pdf")).toBe(true);
    expect(validateFileMagicBytes(Buffer.from("<html><script>"), "image/png")).toBe(false);
  });

  it("IMP-04: RedisRateLimitStore increments via Redis and degrades gracefully to MemoryStore on outage", async () => {
    const fakeRedis = {
      incr: vi.fn().mockResolvedValueOnce(1).mockRejectedValueOnce(new Error("Redis ECONNREFUSED")),
      pexpire: vi.fn().mockResolvedValue(1),
      pttl: vi.fn().mockResolvedValue(60_000),
      decr: vi.fn().mockResolvedValue(0),
      del: vi.fn().mockResolvedValue(1),
    };

    const store = new RedisRateLimitStore(fakeRedis, "rl:test");
    store.init({ windowMs: 60_000 } as never);

    const first = await store.increment("127.0.0.1");
    expect(first.totalHits).toBe(1);
    expect(fakeRedis.pexpire).toHaveBeenCalledTimes(1);

    // Second call simulates Redis failure -> falls back to MemoryStore cleanly
    const second = await store.increment("127.0.0.1");
    expect(second.totalHits).toBe(1);
  });

  it("IMP-05: executes scheduled payment:reconcile background job", async () => {
    const reconcileSpy = vi
      .fn()
      .mockResolvedValue({ checked: 2, paid: 1, failed: 1, unchanged: 0 });
    const notificationsService = new NotificationsService(new NotificationsRepository());

    await processBackgroundJob(
      "payment:reconcile",
      { staleMinutes: 15 },
      {
        authMailer: mailer,
        notificationsService,
        reconcileStaleOrders: reconcileSpy,
      },
    );

    expect(reconcileSpy).toHaveBeenCalledWith(15);
  });
});
