import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { DEFAULT_JOB_OPTIONS } from "../src/infrastructure/queue.js";
import { InMemoryAuthMailer, type AuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import { ConnectionRequestModel } from "../src/modules/connections/connections.models.js";
import {
  FailedJobModel,
  NotificationModel,
} from "../src/modules/notifications/notifications.models.js";
import { NotificationsRepository } from "../src/modules/notifications/notifications.repository.js";
import { NotificationsService } from "../src/modules/notifications/notifications.service.js";
import { StudentProfileModel } from "../src/modules/users/users.models.js";
import { executeJobWithRetry } from "../src/workers/jobProcessor.js";

describe("Phase 4 — Notifications and background jobs", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const app = createApp({ authMailer: mailer });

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
      ConnectionRequestModel.syncIndexes(),
      NotificationModel.syncIndexes(),
      FailedJobModel.syncIndexes(),
    ]);
  }, 60_000);

  afterEach(async () => {
    mailer.clear();
    await Promise.all([
      UserModel.deleteMany({}),
      RefreshSessionModel.deleteMany({}),
      ActionTokenModel.deleteMany({}),
      StudentProfileModel.deleteMany({}),
      ConnectionRequestModel.deleteMany({}),
      NotificationModel.deleteMany({}),
      FailedJobModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("creates connection request and acceptance notifications and enforces read ownership", async () => {
    const alice = await registerUser("alice4@uni.edu", "Alice");
    const bob = await registerUser("bob4@uni.edu", "Bob");

    const unauth = await request(app).get("/api/v1/notifications");
    expect(unauth.status).toBe(401);

    const reqRes = await request(app)
      .post("/api/v1/connections/requests")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ recipientId: bob.userId });
    expect(reqRes.status).toBe(201);
    const requestId = reqRes.body.data.request.id as string;

    // Bob receives unread connection_request notification
    const bobList = await request(app)
      .get("/api/v1/notifications?unreadOnly=true")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobList.status).toBe(200);
    expect(bobList.body.unreadCount).toBe(1);
    expect(bobList.body.data).toHaveLength(1);
    expect(bobList.body.data[0].type).toBe("connection_request");
    const bobNotifId = bobList.body.data[0].id as string;

    // Alice cannot mark Bob's notification read
    const aliceMarkBob = await request(app)
      .post(`/api/v1/notifications/${bobNotifId}/read`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceMarkBob.status).toBe(403);

    // Bob marks notification read
    const bobMark = await request(app)
      .post(`/api/v1/notifications/${bobNotifId}/read`)
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobMark.status).toBe(200);
    expect(bobMark.body.data.notification.readAt).not.toBeNull();

    // Bob accepts -> Alice gets connection_accepted notification
    const acceptRes = await request(app)
      .post(`/api/v1/connections/requests/${requestId}/accept`)
      .set("Authorization", `Bearer ${bob.token}`);
    expect(acceptRes.status).toBe(200);

    const aliceList = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceList.body.unreadCount).toBe(1);
    expect(aliceList.body.data[0].type).toBe("connection_accepted");

    const readAllRes = await request(app)
      .post("/api/v1/notifications/read-all")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(readAllRes.status).toBe(200);
    expect(readAllRes.body.data.updatedCount).toBe(1);
  });

  it("prevents duplicate notifications for the same event under concurrent retries", async () => {
    const alice = await registerUser("dedupe-a@uni.edu", "Alice");
    const notificationsService = new NotificationsService(new NotificationsRepository());
    const dedupeKey = "conn_req_same_event_123";

    const results = await Promise.all([
      notificationsService.createNotificationIdempotent({
        recipientId: alice.userId,
        type: "connection_request",
        title: "New connection request",
        body: "Someone sent a request.",
        dedupeKey,
      }),
      notificationsService.createNotificationIdempotent({
        recipientId: alice.userId,
        type: "connection_request",
        title: "New connection request",
        body: "Someone sent a request.",
        dedupeKey,
      }),
      notificationsService.createNotificationIdempotent({
        recipientId: alice.userId,
        type: "connection_request",
        title: "New connection request",
        body: "Someone sent a request.",
        dedupeKey,
      }),
    ]);

    const createdCount = results.filter((r) => r.created).length;
    expect(createdCount).toBe(1);

    const dbCount = await NotificationModel.countDocuments({ dedupeKey });
    expect(dbCount).toBe(1);
  });

  it("retries transient job failures, records exhausted failures safely, and enforces admin visibility", async () => {
    const notificationsService = new NotificationsService(new NotificationsRepository());
    const student = await registerUser("stud4@uni.edu", "Student");
    const admin = await registerUser("admin4@uni.edu", "Admin", "admin");

    expect(DEFAULT_JOB_OPTIONS.attempts).toBeGreaterThanOrEqual(3);
    expect(DEFAULT_JOB_OPTIONS.backoff).toEqual({ type: "exponential", delay: 1000 });
    expect(DEFAULT_JOB_OPTIONS.removeOnFail).toBe(false);

    // Case 1: Transient failure succeeds on attempt 2 without dead-lettering
    let transientCalls = 0;
    const flakyMailer: AuthMailer = {
      async sendVerificationEmail() {
        transientCalls += 1;
        if (transientCalls === 1) {
          throw new Error("Temporary SMTP timeout");
        }
      },
      async sendPasswordResetEmail() {},
    };

    await executeJobWithRetry(
      "email:verification",
      { email: "stud4@uni.edu", token: "secret-verify-token" },
      "retry-success-key",
      { authMailer: flakyMailer, notificationsService },
      { maxAttempts: 3, baseDelayMs: 1 },
    );
    expect(transientCalls).toBe(2);
    expect(await FailedJobModel.countDocuments({})).toBe(0);

    // Case 2: Exhausted retries record failed job with redacted sensitive payload
    const alwaysFailMailer: AuthMailer = {
      async sendVerificationEmail() {
        throw new Error("Provider API 503 unavailable");
      },
      async sendPasswordResetEmail() {},
    };

    await expect(
      executeJobWithRetry(
        "email:verification",
        { email: "stud4@uni.edu", token: "super-secret-token-never-store" },
        "retry-exhausted-key",
        { authMailer: alwaysFailMailer, notificationsService },
        { maxAttempts: 3, baseDelayMs: 1 },
      ),
    ).rejects.toThrow("Provider API 503 unavailable");

    // Student cannot inspect failed jobs
    const studentFailedJobs = await request(app)
      .get("/api/v1/notifications/failed-jobs")
      .set("Authorization", `Bearer ${student.token}`);
    expect(studentFailedJobs.status).toBe(403);

    // Admin sees failed job with redacted token
    const adminFailedJobs = await request(app)
      .get("/api/v1/notifications/failed-jobs?status=failed")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminFailedJobs.status).toBe(200);
    expect(adminFailedJobs.body.data).toHaveLength(1);
    expect(adminFailedJobs.body.data[0]).toMatchObject({
      jobName: "email:verification",
      dedupeKey: "retry-exhausted-key",
      attemptsMade: 3,
      errorMessage: "Provider API 503 unavailable",
      payloadSummary: {
        emailDomain: "uni.edu",
        token: "[REDACTED]",
      },
    });
  });
});
