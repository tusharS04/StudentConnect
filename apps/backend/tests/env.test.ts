import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

describe("parseEnv", () => {
  it("applies development defaults when optional values are omitted", () => {
    const parsed = parseEnv({});
    expect(parsed.NODE_ENV).toBe("development");
    expect(parsed.PORT).toBe(4000);
    expect(parsed.MONGODB_URI).toBe("mongodb://localhost:27017/studentconnect");
  });

  it("rejects out-of-range ports", () => {
    expect(() => parseEnv({ PORT: "99999" })).toThrow(/Invalid environment configuration/);
  });

  it("rejects default JWT secrets in production", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        MONGODB_URI: "mongodb://mongo:27017/studentconnect",
      }),
    ).toThrow(/Production requires a non-default JWT_ACCESS_SECRET/);
  });

  it("accepts valid production configuration", () => {
    const parsed = parseEnv({
      NODE_ENV: "production",
      PORT: "8080",
      MONGODB_URI: "mongodb://mongo:27017/studentconnect",
      JWT_ACCESS_SECRET: "a-very-strong-production-access-secret-key",
      JWT_REFRESH_SECRET: "a-very-strong-production-refresh-secret-key",
      PAYMENT_WEBHOOK_SECRET: "a-very-strong-production-webhook-secret",
    });
    expect(parsed.NODE_ENV).toBe("production");
    expect(parsed.PORT).toBe(8080);
  });
});
