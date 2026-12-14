import http from "node:http";
import type { AddressInfo } from "node:net";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createAppBundle } from "../src/app.js";
import { createSocketGateway, type SocketGateway } from "../src/infrastructure/socket.js";
import { captureServerException, initTelemetry } from "../src/infrastructure/telemetry.js";
import {
  AccommodationEnquiryModel,
  AccommodationListingModel,
} from "../src/modules/accommodation/accommodation.models.js";
import { InMemoryAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import { ConnectionRequestModel } from "../src/modules/connections/connections.models.js";
import {
  ListingModel,
  OrderModel,
  PaymentWebhookEventModel,
} from "../src/modules/marketplace/marketplace.models.js";
import { ConversationModel, MessageModel } from "../src/modules/messaging/messaging.models.js";
import {
  AuditLogModel,
  BlockModel,
  ReportModel,
} from "../src/modules/moderation/moderation.models.js";
import {
  KnowledgePostModel,
  PostBookmarkModel,
  PostCommentModel,
  PostHelpfulModel,
} from "../src/modules/posts/posts.models.js";
import {
  StudentProfileModel,
  StudentVerificationModel,
} from "../src/modules/users/users.models.js";

function waitForEvent<T = unknown>(
  socket: ClientSocket,
  event: string,
  timeoutMs = 4000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);

    function onEvent(payload: T) {
      clearTimeout(timer);
      resolve(payload);
    }

    socket.once(event, onEvent);
  });
}

describe("Backend completion — verification, privacy lifecycle, comments, geo search, cache, orders, docs", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const { app, authRepo, messagingService, usersService, connectionsService, cache } =
    createAppBundle({ authMailer: mailer });
  let httpServer: http.Server;
  let socketGateway: SocketGateway;
  let baseUrl: string;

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
      await UserModel.updateOne({ _id: userId }, { $set: { role: "admin" } }).exec();
    }
    return {
      userId,
      token: res.body.data.accessToken as string,
    };
  }

  function connectSocket(token: string): ClientSocket {
    return ioClient(baseUrl, {
      transports: ["websocket"],
      auth: { token },
      forceNew: true,
    });
  }

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      UserModel.syncIndexes(),
      RefreshSessionModel.syncIndexes(),
      ActionTokenModel.syncIndexes(),
      StudentProfileModel.syncIndexes(),
      StudentVerificationModel.syncIndexes(),
      ConnectionRequestModel.syncIndexes(),
      KnowledgePostModel.syncIndexes(),
      PostHelpfulModel.syncIndexes(),
      PostBookmarkModel.syncIndexes(),
      PostCommentModel.syncIndexes(),
      AccommodationListingModel.syncIndexes(),
      AccommodationEnquiryModel.syncIndexes(),
      ListingModel.syncIndexes(),
      OrderModel.syncIndexes(),
      PaymentWebhookEventModel.syncIndexes(),
      ConversationModel.syncIndexes(),
      MessageModel.syncIndexes(),
      ReportModel.syncIndexes(),
      BlockModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
    ]);

    httpServer = http.createServer(app);
    socketGateway = await createSocketGateway(httpServer, {
      corsOrigin: "*",
      authRepo,
      messagingService,
      shouldShowOnlineStatus: (userId) => usersService.isShowOnlineStatusEnabled(userId),
      getPresencePeerIds: (userId) => connectionsService.getConnectedUserIds(userId),
      cache,
    });
    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }, 60_000);

  afterEach(async () => {
    mailer.clear();
    await cache.del("sc:v1:metadata");
    await Promise.all([
      UserModel.deleteMany({}),
      RefreshSessionModel.deleteMany({}),
      ActionTokenModel.deleteMany({}),
      StudentProfileModel.deleteMany({}),
      StudentVerificationModel.deleteMany({}),
      ConnectionRequestModel.deleteMany({}),
      KnowledgePostModel.deleteMany({}),
      PostHelpfulModel.deleteMany({}),
      PostBookmarkModel.deleteMany({}),
      PostCommentModel.deleteMany({}),
      AccommodationListingModel.deleteMany({}),
      AccommodationEnquiryModel.deleteMany({}),
      ListingModel.deleteMany({}),
      OrderModel.deleteMany({}),
      PaymentWebhookEventModel.deleteMany({}),
      ConversationModel.deleteMany({}),
      MessageModel.deleteMany({}),
      ReportModel.deleteMany({}),
      BlockModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await socketGateway.close();
    if (httpServer.listening) {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("handles student verification workflow, evidence concealment, admin review, and audit log (IMP-06)", async () => {
    const student = await registerUser("verify-student@university.edu", "Verify Student");
    const admin = await registerUser("verify-admin@university.edu", "Verify Admin", "admin");

    const submitRes = await request(app)
      .post("/api/v1/me/verification")
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        evidenceKey: "private/verification_doc/2026/01/private-id-card.png",
        institutionEmail: "verify-student@iitb.ac.in",
      });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.data.verification.status).toBe("pending");
    expect(submitRes.body.data.verification.evidenceKey).toBeUndefined();

    const myVerificationRes = await request(app)
      .get("/api/v1/me/verification")
      .set("Authorization", `Bearer ${student.token}`);
    expect(myVerificationRes.status).toBe(200);
    expect(myVerificationRes.body.data.verification.status).toBe("pending");
    expect(myVerificationRes.body.data.verification.evidenceKey).toBeUndefined();

    // Non-admin rejected
    const forbiddenQueue = await request(app)
      .get("/api/v1/admin/verifications")
      .set("Authorization", `Bearer ${student.token}`);
    expect(forbiddenQueue.status).toBe(403);

    // Admin sees evidenceKey and approves verification
    const adminQueue = await request(app)
      .get("/api/v1/admin/verifications?status=pending")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminQueue.status).toBe(200);
    expect(adminQueue.body.data).toHaveLength(1);
    expect(adminQueue.body.data[0].evidenceKey).toBe(
      "private/verification_doc/2026/01/private-id-card.png",
    );

    const reviewRes = await request(app)
      .patch(`/api/v1/admin/verifications/${student.userId}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "verified", reviewNote: "Institutional ID verified" });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.verification.status).toBe("verified");

    const meAfter = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${student.token}`);
    expect(meAfter.body.data.profile.verificationStatus).toBe("verified");

    const auditLogsRes = await request(app)
      .get("/api/v1/admin/audit-logs")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(auditLogsRes.status).toBe(200);
    expect(
      auditLogsRes.body.data.some(
        (entry: { action: string }) => entry.action === "verification_reviewed",
      ),
    ).toBe(true);
  });

  it("exports user data and anonymizes/revokes account on DELETE /me (IMP-07)", async () => {
    const user = await registerUser("gdpr@university.edu", "Privacy User");
    const viewer = await registerUser("viewer@university.edu", "Viewer User");

    const exportRes = await request(app)
      .post("/api/v1/me/export")
      .set("Authorization", `Bearer ${user.token}`)
      .send({});
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.data.account.email).toBe("gdpr@university.edu");
    expect(exportRes.body.data.profile.displayName).toBe("Privacy User");
    expect(exportRes.body.data.connectionsCount).toBe(0);

    const deleteRes = await request(app)
      .delete("/api/v1/me")
      .set("Authorization", `Bearer ${user.token}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data.deleted).toBe(true);

    // Existing access token rejected immediately once user status is deleted
    const postDeleteMe = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${user.token}`);
    expect(postDeleteMe.status).toBe(403);
    expect(postDeleteMe.body.error.code).toBe("ACCOUNT_INACTIVE");

    // Deleted user does not appear with old name in student discovery
    const discoverRes = await request(app)
      .get("/api/v1/students?q=Privacy")
      .set("Authorization", `Bearer ${viewer.token}`);
    expect(discoverRes.status).toBe(200);
    expect(discoverRes.body.data).toHaveLength(0);
  });

  it("serves OpenAPI schemas and Swagger UI HTML documentation (IMP-09)", async () => {
    const specRes = await request(app).get("/api/v1/openapi.json");
    expect(specRes.status).toBe(200);
    expect(specRes.body.data.components.schemas.Order).toBeDefined();
    expect(specRes.body.data.paths["/posts/{id}/comments"]).toBeDefined();
    expect(specRes.body.data.paths["/admin/verifications"]).toBeDefined();

    const docsRes = await request(app).get("/api/v1/docs/");
    expect(docsRes.status).toBe(200);
    expect(docsRes.headers["content-type"]).toContain("text/html");
  });

  it("supports post comments, accepted answers, comment reporting, and deletion (IMP-13)", async () => {
    const author = await registerUser("qauthor@university.edu", "Question Author");
    const helper = await registerUser("helper@university.edu", "Helpful Peer");
    const blockedUser = await registerUser("blockedpeer@university.edu", "Blocked Peer");

    await request(app)
      .post("/api/v1/blocks")
      .set("Authorization", `Bearer ${author.token}`)
      .send({ blockedUserId: blockedUser.userId });

    const postRes = await request(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${author.token}`)
      .send({
        type: "question",
        title: "Best algorithms textbook for semester 3?",
        body: "Looking for recommendations with clear worked proofs and practice exercises.",
        topicTags: ["dsa"],
      });
    expect(postRes.status).toBe(201);
    const postId = postRes.body.data.post.id as string;

    const blockedCommentRes = await request(app)
      .post(`/api/v1/posts/${postId}/comments`)
      .set("Authorization", `Bearer ${blockedUser.token}`)
      .send({ body: "Blocked comment should fail" });
    expect(blockedCommentRes.status).toBe(404);

    const commentRes = await request(app)
      .post(`/api/v1/posts/${postId}/comments`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ body: "CLRS plus Erickson's Algorithms book is a great combination." });
    expect(commentRes.status).toBe(201);
    const commentId = commentRes.body.data.comment.id as string;

    // Non-author cannot accept answer
    const nonAuthorAccept = await request(app)
      .post(`/api/v1/posts/${postId}/comments/${commentId}/accept`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({});
    expect(nonAuthorAccept.status).toBe(403);

    const acceptRes = await request(app)
      .post(`/api/v1/posts/${postId}/comments/${commentId}/accept`)
      .set("Authorization", `Bearer ${author.token}`)
      .send({});
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.comment.isAccepted).toBe(true);

    const acceptedPostRes = await request(app).get(`/api/v1/posts/${postId}`);
    expect(acceptedPostRes.status).toBe(200);
    expect(acceptedPostRes.body.data.post.acceptedCommentId).toBe(commentId);

    const listCommentsRes = await request(app).get(`/api/v1/posts/${postId}/comments`);
    expect(listCommentsRes.status).toBe(200);
    expect(listCommentsRes.body.data).toHaveLength(1);
    expect(listCommentsRes.body.data[0].isAccepted).toBe(true);

    // Report comment
    const reportCommentRes = await request(app)
      .post("/api/v1/reports")
      .set("Authorization", `Bearer ${author.token}`)
      .send({
        targetType: "comment",
        targetId: commentId,
        reason: "other",
        details: "Testing comment moderation report",
      });
    expect(reportCommentRes.status).toBe(201);

    // Comment author deletes own comment
    const deleteCommentRes = await request(app)
      .delete(`/api/v1/posts/${postId}/comments/${commentId}`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(deleteCommentRes.status).toBe(200);
    expect(deleteCommentRes.body.data.deleted).toBe(true);

    const postAfterDelete = await request(app).get(`/api/v1/posts/${postId}`);
    expect(postAfterDelete.body.data.post.acceptedCommentId).toBeNull();
  });

  it("filters accommodation listings by geo radius without leaking private geo coordinates (IMP-14)", async () => {
    const owner = await registerUser("host@university.edu", "Host Student");

    const invalidGeoQuery = await request(app).get("/api/v1/accommodation?lat=12.93");
    expect(invalidGeoQuery.status).toBe(400);

    const firstListing = await request(app)
      .post("/api/v1/accommodation")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        posterRole: "owner",
        listingType: "room",
        title: "Koramangala quiet single room",
        description: "Close to bus stop with high-speed broadband and study desk.",
        rentMinor: 1200000,
        depositMinor: 2400000,
        city: "Bengaluru",
        area: "Koramangala",
        exactAddress: "Flat 4B, Secret Lane",
        geo: { latitude: 12.9352, longitude: 77.6245 },
        availableFrom: new Date(Date.now() + 86400_000).toISOString(),
        occupancy: 1,
        amenities: ["wifi", "furnished"],
      });
    expect(firstListing.status).toBe(201);

    const secondListing = await request(app)
      .post("/api/v1/accommodation")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        posterRole: "owner",
        listingType: "room",
        title: "Kothrud student room",
        description: "Quiet residential area in Pune with attached balcony.",
        rentMinor: 900000,
        depositMinor: 1800000,
        city: "Pune",
        area: "Kothrud",
        exactAddress: "Flat 9, Hidden Terrace",
        geo: { latitude: 18.5074, longitude: 73.8077 },
        availableFrom: new Date(Date.now() + 86400_000).toISOString(),
        occupancy: 1,
        amenities: ["wifi"],
      });
    expect(secondListing.status).toBe(201);

    const nearRes = await request(app).get("/api/v1/accommodation?lat=12.94&lng=77.63&radiusKm=10");
    expect(nearRes.status).toBe(200);
    expect(nearRes.body.data).toHaveLength(1);
    expect(nearRes.body.data[0].title).toBe("Koramangala quiet single room");
    expect(nearRes.body.data[0].exactAddress).toBeUndefined();
    expect(nearRes.body.data[0].geo).toBeUndefined();
  });

  it("caches metadata, enforces privacy preferences, suppresses read receipts when disabled, and broadcasts socket presence/typing (IMP-15)", async () => {
    const firstMeta = await request(app).get("/api/v1/metadata");
    expect(firstMeta.status).toBe(200);
    expect(firstMeta.headers["x-cache"]).toBe("MISS");
    expect(firstMeta.body.data.metadata.appName).toBe("StudentConnect");

    const secondMeta = await request(app).get("/api/v1/metadata");
    expect(secondMeta.status).toBe(200);
    expect(secondMeta.headers["x-cache"]).toBe("HIT");

    const alice = await registerUser("alice-pref@university.edu", "Alice Pref");
    const bob = await registerUser("bob-pref@university.edu", "Bob Pref");

    // Connect Alice & Bob so presence:update targets connected peer rooms
    const reqConn = await request(app)
      .post("/api/v1/connections/requests")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ recipientId: bob.userId });
    await request(app)
      .post(`/api/v1/connections/requests/${reqConn.body.data.request.id}/accept`)
      .set("Authorization", `Bearer ${bob.token}`)
      .send({});

    // Alice disables read receipts
    const prefUpdate = await request(app)
      .patch("/api/v1/me/preferences")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ readReceiptsEnabled: false });
    expect(prefUpdate.status).toBe(200);
    expect(prefUpdate.body.data.preferences.readReceiptsEnabled).toBe(false);

    const convRes = await request(app)
      .post("/api/v1/conversations")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({ participantId: alice.userId });
    const convId = convRes.body.data.conversation.id as string;

    const bobSocket = connectSocket(bob.token);
    await waitForEvent(bobSocket, "connect");
    await new Promise<void>((resolve) => {
      bobSocket.emit("conversation:join", convId, () => resolve());
    });

    // Listen for presence when Alice connects
    const presencePromise = waitForEvent<{ userId: string; online: boolean }>(
      bobSocket,
      "presence:update",
    );
    const aliceSocket = connectSocket(alice.token);
    await waitForEvent(aliceSocket, "connect");
    const presence = await presencePromise;
    expect(presence.userId).toBe(alice.userId);
    expect(presence.online).toBe(true);

    // Join room and verify typing:start
    await new Promise<void>((resolve) => {
      aliceSocket.emit("conversation:join", convId, () => resolve());
    });
    const typingPromise = waitForEvent<{ conversationId: string; userId: string }>(
      bobSocket,
      "typing:start",
    );
    aliceSocket.emit("typing:start", convId);
    const typingEvent = await typingPromise;
    expect(typingEvent.conversationId).toBe(convId);
    expect(typingEvent.userId).toBe(alice.userId);

    // Bob sends a message, Alice marks read with readReceiptsEnabled=false -> no message:read event
    await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${bob.token}`)
      .send({ body: "Hello Alice!", clientMessageId: "client-msg-pref-1" });

    let receivedReadEvent = false;
    bobSocket.on("message:read", () => {
      receivedReadEvent = true;
    });

    const markReadDisabled = await request(app)
      .post(`/api/v1/conversations/${convId}/read`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({});
    expect(markReadDisabled.status).toBe(200);
    await new Promise((r) => setTimeout(r, 150));
    expect(receivedReadEvent).toBe(false);

    // Re-enable read receipts -> message:read IS emitted
    await request(app)
      .patch("/api/v1/me/preferences")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ readReceiptsEnabled: true });

    const readEventPromise = waitForEvent<{ userId: string }>(bobSocket, "message:read");
    await request(app)
      .post(`/api/v1/conversations/${convId}/read`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({});
    const readEvt = await readEventPromise;
    expect(readEvt.userId).toBe(alice.userId);

    aliceSocket.disconnect();
    bobSocket.disconnect();
  });

  it("lists marketplace orders by buyer and seller role", async () => {
    const seller = await registerUser("seller-ord@university.edu", "Seller User");
    const buyer = await registerUser("buyer-ord@university.edu", "Buyer User");
    const outsider = await registerUser("outsider-ord@university.edu", "Outsider User");

    const listingRes = await request(app)
      .post("/api/v1/listings")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({
        title: "TI-84 Graphing Calculator",
        description: "Barely used graphing calculator for engineering exams.",
        category: "electronics",
        condition: "like_new",
        priceMinor: 450000,
        currency: "INR",
        location: { city: "Delhi", area: "Hauz Khas" },
      });
    expect(listingRes.status).toBe(201);
    const listingId = listingRes.body.data.listing.id as string;

    const orderRes = await request(app)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer.token}`)
      .set("Idempotency-Key", "order-list-test-key-001")
      .send({ listingId });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.data.order.id as string;

    const buyerOrders = await request(app)
      .get("/api/v1/orders?role=buyer")
      .set("Authorization", `Bearer ${buyer.token}`);
    expect(buyerOrders.status).toBe(200);
    expect(buyerOrders.body.data).toHaveLength(1);
    expect(buyerOrders.body.data[0].id).toBe(orderId);

    const sellerOrders = await request(app)
      .get("/api/v1/orders?role=seller")
      .set("Authorization", `Bearer ${seller.token}`);
    expect(sellerOrders.status).toBe(200);
    expect(sellerOrders.body.data).toHaveLength(1);
    expect(sellerOrders.body.data[0].id).toBe(orderId);

    const outsiderOrders = await request(app)
      .get("/api/v1/orders?role=buyer")
      .set("Authorization", `Bearer ${outsider.token}`);
    expect(outsiderOrders.status).toBe(200);
    expect(outsiderOrders.body.data).toHaveLength(0);
  });

  it("initializes and shuts down OpenTelemetry and Sentry hooks safely (IMP-16)", async () => {
    const disabledHandle = initTelemetry();
    expect(disabledHandle.otelEnabled).toBe(false);
    expect(disabledHandle.sentryEnabled).toBe(false);
    captureServerException(new Error("Ignored when Sentry is unconfigured"));
    await disabledHandle.shutdown();

    const enabledHandle = initTelemetry({
      serviceName: "studentconnect-test",
      otlpEndpoint: "http://127.0.0.1:4318/v1/traces",
      sentryDsn: "https://public@example.ingest.sentry.io/123456",
      forceEnableInTest: true,
    });
    expect(enabledHandle.otelEnabled).toBe(true);
    expect(enabledHandle.sentryEnabled).toBe(true);
    await enabledHandle.shutdown();
  });
});
