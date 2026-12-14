import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { hashOpaqueToken } from "../src/modules/auth/auth.crypto.js";
import { InMemoryAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import { toStudentProfileDto } from "../src/modules/users/users.dto.js";
import { StudentProfileModel } from "../src/modules/users/users.models.js";

function extractCookieValue(res: request.Response, cookieName: string): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const cookie of list) {
    const prefix = `${cookieName}=`;
    if (cookie.startsWith(prefix)) {
      return cookie.slice(prefix.length).split(";")[0] ?? "";
    }
  }
  return "";
}

describe("Phase 1 — Identity and profiles", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const app = createApp({ authMailer: mailer });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      UserModel.syncIndexes(),
      RefreshSessionModel.syncIndexes(),
      ActionTokenModel.syncIndexes(),
      StudentProfileModel.syncIndexes(),
    ]);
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

  it("registers a student, returns safe DTO + HttpOnly cookie, and rejects duplicate email", async () => {
    const first = await request(app).post("/api/v1/auth/register").send({
      email: "  Alice@University.edu ",
      password: "Password123!",
      displayName: "Alice Verma",
      institutionId: "iit-delhi",
      city: "New Delhi",
    });

    expect(first.status).toBe(201);
    expect(first.body.data.accessToken).toBeTruthy();
    expect(first.body.data.user.email).toBe("alice@university.edu");
    expect(first.body.data.user.passwordHash).toBeUndefined();
    expect(first.body.data.profile.displayName).toBe("Alice Verma");
    expect(first.headers["set-cookie"]?.[0]).toContain("sc_refresh_token=");
    expect(first.headers["set-cookie"]?.[0]).toContain("HttpOnly");
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.kind).toBe("verification");

    const duplicate = await request(app).post("/api/v1/auth/register").send({
      email: "alice@university.edu",
      password: "AnotherPassword123!",
      displayName: "Alice Duplicate",
    });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("CONFLICT");
  });

  it("authenticates valid credentials and rejects invalid credentials generically", async () => {
    await request(app).post("/api/v1/auth/register").send({
      email: "bob@university.edu",
      password: "Password123!",
      displayName: "Bob Rao",
    });

    const okLogin = await request(app).post("/api/v1/auth/login").send({
      email: "bob@university.edu",
      password: "Password123!",
    });
    expect(okLogin.status).toBe(200);
    expect(okLogin.body.data.accessToken).toBeTruthy();

    const wrongPassword = await request(app).post("/api/v1/auth/login").send({
      email: "bob@university.edu",
      password: "WrongPassword!",
    });
    const unknownUser = await request(app).post("/api/v1/auth/login").send({
      email: "nobody@university.edu",
      password: "Password123!",
    });

    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownUser.body.error.message);
  });

  it("rejects unauthorized and expired access tokens on /api/v1/me", async () => {
    const missingAuth = await request(app).get("/api/v1/me");
    expect(missingAuth.status).toBe(401);

    const reg = await request(app).post("/api/v1/auth/register").send({
      email: "carol@university.edu",
      password: "Password123!",
      displayName: "Carol Nair",
    });

    const expiredToken = jwt.sign(
      { sub: reg.body.data.user.id, role: "student", type: "access" },
      env.JWT_ACCESS_SECRET,
      { expiresIn: -10 },
    );

    const expiredRes = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe("TOKEN_EXPIRED");

    const validRes = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${reg.body.data.accessToken}`);
    expect(validRes.status).toBe(200);
    expect(validRes.body.data.user.email).toBe("carol@university.edu");
    expect(validRes.body.data.profile.displayName).toBe("Carol Nair");
  });

  it("updates only own allowed profile fields and enforces visibility rules in DTOs", async () => {
    const reg = await request(app).post("/api/v1/auth/register").send({
      email: "dave@university.edu",
      password: "Password123!",
      displayName: "Dave Patel",
    });
    const token = reg.body.data.accessToken as string;

    const patchRes = await request(app)
      .patch("/api/v1/me/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({
        course: "B.Tech CSE",
        studyYear: 3,
        city: "Bengaluru",
        interests: ["backend", "distributed-systems"],
        visibility: { city: "connections" },
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.profile).toMatchObject({
      course: "B.Tech CSE",
      studyYear: 3,
      city: "Bengaluru",
      visibility: { city: "connections" },
    });

    // Rejects unexpected privilege-escalation fields
    const forbiddenField = await request(app)
      .patch("/api/v1/me/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ verificationStatus: "verified" });
    expect(forbiddenField.status).toBe(400);
    expect(forbiddenField.body.error.code).toBe("VALIDATION_ERROR");

    const profileDoc = await StudentProfileModel.findOne({
      userId: reg.body.data.user.id,
    }).exec();
    expect(profileDoc).not.toBeNull();
    expect(toStudentProfileDto(profileDoc!, "public").city).toBeNull();
    expect(toStudentProfileDto(profileDoc!, "connection").city).toBe("Bengaluru");
    expect(toStudentProfileDto(profileDoc!, "self").city).toBe("Bengaluru");
  });

  it("rotates refresh tokens, enforces CSRF on cookie endpoints, and supports logout", async () => {
    const agent = request.agent(app);
    const regRes = await agent.post("/api/v1/auth/register").send({
      email: "eve@university.edu",
      password: "Password123!",
      displayName: "Eve Khan",
    });
    let csrfToken = extractCookieValue(regRes, "sc_csrf_token");
    expect(csrfToken).toBeTruthy();

    const cookiesAfterRegister = await RefreshSessionModel.find({}).lean();
    expect(cookiesAfterRegister).toHaveLength(1);

    // Cookie-authenticated refresh without CSRF header must be rejected
    const missingCsrfRes = await agent.post("/api/v1/auth/refresh").send({});
    expect(missingCsrfRes.status).toBe(403);
    expect(missingCsrfRes.body.error.code).toBe("FORBIDDEN");

    const refreshRes = await agent
      .post("/api/v1/auth/refresh")
      .set("x-csrf-token", csrfToken)
      .send({});
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();
    csrfToken = extractCookieValue(refreshRes, "sc_csrf_token") || csrfToken;

    // Logout revokes current active session
    const logoutRes = await agent
      .post("/api/v1/auth/logout")
      .set("x-csrf-token", csrfToken)
      .send({});
    expect(logoutRes.status).toBe(200);

    const afterLogoutRefresh = await agent
      .post("/api/v1/auth/refresh")
      .set("x-csrf-token", csrfToken)
      .send({});
    expect(afterLogoutRefresh.status).toBe(401);
  });

  it("verifies email tokens and rejects expired or reused tokens", async () => {
    await request(app).post("/api/v1/auth/register").send({
      email: "frank@university.edu",
      password: "Password123!",
      displayName: "Frank Mehta",
    });

    const sentToken = mailer.sent[0]!.token;
    const verifyRes = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ token: sentToken });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.user.emailVerifiedAt).not.toBeNull();

    // Reusing consumed token fails
    const reuseRes = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ token: sentToken });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error.code).toBe("INVALID_TOKEN");

    // Expired token fails with TOKEN_EXPIRED
    const user = await UserModel.findOne({ email: "frank@university.edu" }).exec();
    const expiredRaw = "expired-verification-token";
    await ActionTokenModel.create({
      userId: user!._id,
      type: "email_verification",
      tokenHash: hashOpaqueToken(expiredRaw),
      expiresAt: new Date(Date.now() - 60_000),
    });

    const expiredVerify = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ token: expiredRaw });
    expect(expiredVerify.status).toBe(400);
    expect(expiredVerify.body.error.code).toBe("TOKEN_EXPIRED");
  });

  it("completes password reset flow and revokes prior sessions", async () => {
    const agent = request.agent(app);
    const regRes = await agent.post("/api/v1/auth/register").send({
      email: "grace@university.edu",
      password: "OldPassword123!",
      displayName: "Grace Sen",
    });
    const csrfToken = extractCookieValue(regRes, "sc_csrf_token");
    mailer.clear();

    const forgotKnown = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: "grace@university.edu" });
    const forgotUnknown = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: "unknown@university.edu" });

    expect(forgotKnown.status).toBe(200);
    expect(forgotUnknown.status).toBe(200);
    expect(forgotKnown.body.data.message).toBe(forgotUnknown.body.data.message);
    expect(mailer.sent).toHaveLength(1);

    const resetToken = mailer.sent[0]!.token;
    const resetRes = await request(app).post("/api/v1/auth/reset-password").send({
      token: resetToken,
      newPassword: "NewPassword123!",
    });
    expect(resetRes.status).toBe(200);

    // Prior refresh session is revoked
    const staleRefresh = await agent
      .post("/api/v1/auth/refresh")
      .set("x-csrf-token", csrfToken)
      .send({});
    expect(staleRefresh.status).toBe(401);

    // Old password rejected, new password accepted
    const oldLogin = await request(app).post("/api/v1/auth/login").send({
      email: "grace@university.edu",
      password: "OldPassword123!",
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post("/api/v1/auth/login").send({
      email: "grace@university.edu",
      password: "NewPassword123!",
    });
    expect(newLogin.status).toBe(200);
  });
});
