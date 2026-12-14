import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { errorHandler } from "../src/middleware/errorHandler.js";
import { requestIdMiddleware } from "../src/middleware/requestContext.js";
import { validateRequest } from "../src/middleware/validate.js";
import express from "express";

describe("API foundation", () => {
  it("returns health envelope with generated requestId", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.body.data).toMatchObject({
      service: "studentconnect-api",
      database: "disconnected",
    });
    expect(res.body.data.status).toBe("degraded");
    expect(res.body.meta.requestId).toBe(res.headers["x-request-id"]);
  });

  it("echoes a valid incoming x-request-id header", async () => {
    const app = createApp();
    const customId = "req-test-12345";
    const res = await request(app).get("/api/v1/health").set("x-request-id", customId);

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBe(customId);
    expect(res.body.meta.requestId).toBe(customId);
  });

  it("returns structured 404 error envelope for unknown routes", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({
      code: "NOT_FOUND",
    });
    expect(res.body.meta.requestId).toBeTruthy();
  });

  it("returns structured 400 error for malformed JSON body", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/api/v1/health")
      .set("Content-Type", "application/json")
      .send("{invalid-json");

    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({
      code: "INVALID_JSON",
    });
  });

  it("returns structured 400 VALIDATION_ERROR when Zod validation fails", async () => {
    const app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.post(
      "/test-validate",
      validateRequest({
        body: z.object({ email: z.string().email() }).strict(),
      }),
      (_req, res) => res.status(200).json({ ok: true }),
    );
    app.use(errorHandler);

    const res = await request(app)
      .post("/test-validate")
      .send({ email: "not-an-email", extra: true });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });
});
