import { execFile } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

const execFileAsync = promisify(execFile);
import { InMemoryAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import {
  AuditLogModel,
  BlockModel,
  ReportModel,
} from "../src/modules/moderation/moderation.models.js";
import { KnowledgePostModel } from "../src/modules/posts/posts.models.js";
import { StudentProfileModel } from "../src/modules/users/users.models.js";

describe("Phase 8 — Production hardening, observability, admin audit & load test", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const app = createApp({ authMailer: mailer, corsOrigin: "https://studentconnect.example" });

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
      KnowledgePostModel.syncIndexes(),
      ReportModel.syncIndexes(),
      BlockModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
    ]);
  }, 60_000);

  afterEach(async () => {
    mailer.clear();
    if (mongoose.connection.readyState !== 1) {
      return;
    }
    await Promise.all([
      UserModel.deleteMany({}),
      RefreshSessionModel.deleteMany({}),
      ActionTokenModel.deleteMany({}),
      StudentProfileModel.deleteMany({}),
      KnowledgePostModel.deleteMany({}),
      ReportModel.deleteMany({}),
      BlockModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("exposes readiness probe, Prometheus/JSON metrics, and security headers", async () => {
    const readyRes = await request(app).get("/api/v1/health/ready");
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.data.status).toBe("ok");
    expect(readyRes.headers["x-powered-by"]).toBeUndefined();
    expect(readyRes.headers["x-content-type-options"]).toBe("nosniff");

    const promMetrics = await request(app).get("/api/v1/metrics");
    expect(promMetrics.status).toBe(200);
    expect(promMetrics.text).toContain("studentconnect_http_requests_total");
    expect(promMetrics.text).toContain("studentconnect_http_request_duration_ms_bucket");

    const jsonMetrics = await request(app).get("/api/v1/metrics").set("Accept", "application/json");
    expect(jsonMetrics.status).toBe(200);
    expect(jsonMetrics.body.data.totalRequests).toBeGreaterThan(0);
  });

  it("enforces admin moderation workflow, immutable audit logs, and user suspension", async () => {
    const author = await registerUser("bad-actor@uni.edu", "Bad Actor");
    const reporter = await registerUser("reporter@uni.edu", "Reporter");
    const admin = await registerUser("mod-admin@uni.edu", "Admin", "admin");

    const postRes = await request(app)
      .post("/api/v1/posts")
      .set("Authorization", `Bearer ${author.token}`)
      .send({
        type: "resource",
        title: "Spam Link Post",
        body: "Suspicious promotional post that violates community guidelines.",
      });
    const postId = postRes.body.data.post.id as string;

    const postReportRes = await request(app)
      .post("/api/v1/reports")
      .set("Authorization", `Bearer ${reporter.token}`)
      .send({
        targetType: "post",
        targetId: postId,
        reason: "Spam promotion",
      });
    const postReportId = postReportRes.body.data.report.id as string;

    // Student cannot access admin queue or audit logs
    const studentQueue = await request(app)
      .get("/api/v1/admin/reports")
      .set("Authorization", `Bearer ${reporter.token}`);
    expect(studentQueue.status).toBe(403);

    const studentAudit = await request(app)
      .get("/api/v1/admin/audit-logs")
      .set("Authorization", `Bearer ${reporter.token}`);
    expect(studentAudit.status).toBe(403);

    // Admin hides the reported post
    const reviewRes = await request(app)
      .patch(`/api/v1/admin/reports/${postReportId}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        status: "resolved",
        resolutionNote: "Confirmed spam post; hidden from public feed",
        enforcement: "hide",
      });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.report.status).toBe("resolved");

    // Hidden post no longer visible to public
    const hiddenDetail = await request(app).get(`/api/v1/posts/${postId}`);
    expect(hiddenDetail.status).toBe(404);

    // Admin reports & suspends abusive user
    const userReportRes = await request(app)
      .post("/api/v1/reports")
      .set("Authorization", `Bearer ${reporter.token}`)
      .send({
        targetType: "user",
        targetId: author.userId,
        reason: "Repeated spam",
      });
    const suspendRes = await request(app)
      .patch(`/api/v1/admin/reports/${userReportRes.body.data.report.id}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        status: "resolved",
        resolutionNote: "Account suspended for repeated spam",
        enforcement: "suspend_user",
      });
    expect(suspendRes.status).toBe(200);

    // Suspended user's token is rejected
    const suspendedMe = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${author.token}`);
    expect(suspendedMe.status).toBe(403);
    expect(suspendedMe.body.error.code).toBe("ACCOUNT_INACTIVE");

    // Audit trail contains both admin actions
    const auditLogs = await request(app)
      .get("/api/v1/admin/audit-logs")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(auditLogs.status).toBe(200);
    expect(auditLogs.body.data).toHaveLength(2);
  });

  it("handles concurrent load cleanly and reports 503 readiness when database is disconnected", async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${addr.port}/api/v1/health/ready`;

    try {
      const scriptPath = path.resolve(process.cwd(), "../../scripts/load-test.mjs");
      const { stdout } = await execFileAsync(process.execPath, [
        scriptPath,
        "--url",
        url,
        "--requests",
        "100",
        "--concurrency",
        "20",
      ]);
      const bench = JSON.parse(stdout) as {
        totalRequests: number;
        serverErrors: number;
        networkErrors: number;
        p95Ms: number;
      };
      expect(bench.totalRequests).toBe(100);
      expect(bench.serverErrors).toBe(0);
      expect(bench.networkErrors).toBe(0);
      expect(bench.p95Ms).toBeLessThan(1000);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // Disconnecting DB turns readiness probe into 503 degraded
    await mongoose.disconnect();
    const unreadyRes = await request(app).get("/api/v1/health/ready");
    expect(unreadyRes.status).toBe(503);
    expect(unreadyRes.body.data.status).toBe("degraded");
  });
});
