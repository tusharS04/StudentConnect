import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";

export type PaymentProviderName = "sandbox" | "razorpay" | "stripe";
export type ProviderPaymentStatus = "pending" | "paid" | "failed";

export interface ProviderOrderResult {
  providerOrderId: string;
  checkoutUrl: string;
}

export interface PaymentProviderAdapter {
  readonly providerName: PaymentProviderName;
  createOrder(input: {
    orderId: string;
    amountMinor: number;
    currency: string;
  }): Promise<ProviderOrderResult>;
  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean;
  fetchOrderStatus(providerOrderId: string): Promise<ProviderPaymentStatus>;
}

/**
 * Computes an HMAC-SHA256 hex signature for webhook payloads.
 */
export function computeWebhookSignature(rawBody: Buffer | string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

function constantTimeHexEquals(expectedHex: string, providedHex: string): boolean {
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const providedBuf = Buffer.from(providedHex.trim(), "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Sandbox payment provider implementing signed webhooks and controllable provider status lookups.
 */
export class SandboxPaymentProvider implements PaymentProviderAdapter {
  public readonly providerName: PaymentProviderName = "sandbox";
  private readonly statusOverrides = new Map<string, ProviderPaymentStatus>();

  constructor(private readonly webhookSecret: string) {}

  async createOrder(input: {
    orderId: string;
    amountMinor: number;
    currency: string;
  }): Promise<ProviderOrderResult> {
    const providerOrderId = `sbx_ord_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
    this.statusOverrides.set(providerOrderId, "pending");
    return {
      providerOrderId,
      checkoutUrl: `/sandbox-checkout/${providerOrderId}?orderId=${input.orderId}`,
    };
  }

  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
    if (!signatureHeader) {
      return false;
    }
    const expected = computeWebhookSignature(rawBody, this.webhookSecret);
    return constantTimeHexEquals(expected, signatureHeader);
  }

  setProviderOrderStatus(providerOrderId: string, status: ProviderPaymentStatus): void {
    this.statusOverrides.set(providerOrderId, status);
  }

  async fetchOrderStatus(providerOrderId: string): Promise<ProviderPaymentStatus> {
    return this.statusOverrides.get(providerOrderId) ?? "pending";
  }
}

/**
 * Razorpay payment adapter using Razorpay Orders REST API and HMAC-SHA256 webhook signatures.
 */
export class RazorpayPaymentProvider implements PaymentProviderAdapter {
  public readonly providerName: PaymentProviderName = "razorpay";

  constructor(
    private readonly keyId: string,
    private readonly keySecret: string,
    private readonly webhookSecret: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private authHeader(): string {
    return `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64")}`;
  }

  async createOrder(input: {
    orderId: string;
    amountMinor: number;
    currency: string;
  }): Promise<ProviderOrderResult> {
    const res = await this.fetchImpl("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: this.authHeader(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amountMinor,
        currency: input.currency,
        receipt: input.orderId,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      throw new Error(`Razorpay createOrder failed with status ${res.status}`);
    }

    const body = (await res.json()) as { id: string };
    return {
      providerOrderId: body.id,
      checkoutUrl: `https://checkout.razorpay.com/v1/checkout.js?order_id=${encodeURIComponent(body.id)}`,
    };
  }

  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
    if (!signatureHeader) {
      return false;
    }
    const expected = computeWebhookSignature(rawBody, this.webhookSecret);
    return constantTimeHexEquals(expected, signatureHeader);
  }

  async fetchOrderStatus(providerOrderId: string): Promise<ProviderPaymentStatus> {
    const res = await this.fetchImpl(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(providerOrderId)}`,
      {
        headers: { Authorization: this.authHeader() },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) {
      return "pending";
    }
    const body = (await res.json()) as { status?: string };
    if (body.status === "paid") return "paid";
    return "pending";
  }
}

/**
 * Stripe PaymentIntents adapter supporting v1 timestamped webhook signature verification.
 */
export class StripePaymentProvider implements PaymentProviderAdapter {
  public readonly providerName: PaymentProviderName = "stripe";

  constructor(
    private readonly secretKey: string,
    private readonly webhookSecret: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async createOrder(input: {
    orderId: string;
    amountMinor: number;
    currency: string;
  }): Promise<ProviderOrderResult> {
    const params = new URLSearchParams({
      amount: String(input.amountMinor),
      currency: input.currency.toLowerCase(),
      "metadata[orderId]": input.orderId,
    });

    const res = await this.fetchImpl("https://api.stripe.com/v1/payment_intents", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      throw new Error(`Stripe createOrder failed with status ${res.status}`);
    }

    const body = (await res.json()) as { id: string; client_secret?: string };
    return {
      providerOrderId: body.id,
      checkoutUrl: `/stripe-checkout/${encodeURIComponent(body.id)}`,
    };
  }

  verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
    if (!signatureHeader) {
      return false;
    }
    const parts = signatureHeader.split(",").map((p) => p.trim());
    const timestampPart = parts.find((p) => p.startsWith("t="))?.slice(2);
    const sigPart = parts.find((p) => p.startsWith("v1="))?.slice(3);
    if (!timestampPart || !sigPart) {
      return false;
    }

    const timestampSec = Number(timestampPart);
    if (!Number.isFinite(timestampSec)) {
      return false;
    }
    if (Math.abs(Math.floor(Date.now() / 1000) - timestampSec) > 300) {
      return false;
    }

    const signedPayload = `${timestampPart}.${rawBody.toString("utf8")}`;
    const expected = computeWebhookSignature(signedPayload, this.webhookSecret);
    return constantTimeHexEquals(expected, sigPart);
  }

  async fetchOrderStatus(providerOrderId: string): Promise<ProviderPaymentStatus> {
    const res = await this.fetchImpl(
      `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(providerOrderId)}`,
      {
        headers: { Authorization: `Bearer ${this.secretKey}` },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) {
      return "pending";
    }
    const body = (await res.json()) as { status?: string };
    if (body.status === "succeeded") return "paid";
    if (body.status === "canceled") return "failed";
    return "pending";
  }
}

/**
 * Selects the configured payment provider adapter based on environment configuration.
 */
export function createDefaultPaymentProvider(): PaymentProviderAdapter {
  if (
    env.PAYMENT_PROVIDER === "razorpay" &&
    env.RAZORPAY_KEY_ID &&
    env.RAZORPAY_KEY_SECRET &&
    env.RAZORPAY_WEBHOOK_SECRET
  ) {
    return new RazorpayPaymentProvider(
      env.RAZORPAY_KEY_ID,
      env.RAZORPAY_KEY_SECRET,
      env.RAZORPAY_WEBHOOK_SECRET,
    );
  }
  if (env.PAYMENT_PROVIDER === "stripe" && env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET) {
    return new StripePaymentProvider(env.STRIPE_SECRET_KEY, env.STRIPE_WEBHOOK_SECRET);
  }
  return new SandboxPaymentProvider(env.PAYMENT_WEBHOOK_SECRET);
}
