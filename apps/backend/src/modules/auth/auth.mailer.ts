import { env } from "../../config/env.js";
import type { JobDispatcher } from "../../infrastructure/queue.js";
import { logger } from "../../shared/logger.js";
import { hashOpaqueToken } from "./auth.crypto.js";

export interface AuthMailer {
  sendVerificationEmail(email: string, token: string): Promise<void>;
  sendPasswordResetEmail(email: string, token: string): Promise<void>;
}

/**
 * Enqueues auth email delivery onto the background job dispatcher with hashed deduplication keys.
 */
export class QueuedAuthMailer implements AuthMailer {
  constructor(private readonly dispatcher: JobDispatcher) {}

  async sendVerificationEmail(email: string, token: string): Promise<void> {
    await this.dispatcher.enqueue(
      "email:verification",
      { email, token },
      `email_verify_${hashOpaqueToken(token)}`,
    );
  }

  async sendPasswordResetEmail(email: string, token: string): Promise<void> {
    await this.dispatcher.enqueue(
      "email:password_reset",
      { email, token },
      `pw_reset_${hashOpaqueToken(token)}`,
    );
  }
}

/**
 * Default auth email dispatcher when no external email provider is configured.
 * Never logs plaintext tokens.
 */
export class LogOnlyAuthMailer implements AuthMailer {
  async sendVerificationEmail(email: string, _token: string): Promise<void> {
    logger.info({ emailDomain: email.split("@")[1] ?? "unknown" }, "Queued verification email");
  }

  async sendPasswordResetEmail(email: string, _token: string): Promise<void> {
    logger.info({ emailDomain: email.split("@")[1] ?? "unknown" }, "Queued password reset email");
  }
}

/**
 * Transactional email provider using the Resend HTTP API.
 */
export class ResendAuthMailer implements AuthMailer {
  constructor(
    private readonly apiKey: string,
    private readonly fromAddress: string,
    private readonly appBaseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async sendVerificationEmail(email: string, token: string): Promise<void> {
    const verifyUrl = `${this.appBaseUrl.replace(/\/$/, "")}/verify-email?token=${encodeURIComponent(token)}`;
    await this.sendEmail({
      to: email,
      subject: "Verify your StudentConnect email",
      text: `Welcome to StudentConnect. Verify your email using this link: ${verifyUrl}`,
    });
  }

  async sendPasswordResetEmail(email: string, token: string): Promise<void> {
    const resetUrl = `${this.appBaseUrl.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;
    await this.sendEmail({
      to: email,
      subject: "Reset your StudentConnect password",
      text: `Reset your StudentConnect password using this link: ${resetUrl}`,
    });
  }

  private async sendEmail(input: { to: string; subject: string; text: string }): Promise<void> {
    const response = await this.fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.fromAddress,
        to: [input.to],
        subject: input.subject,
        text: input.text,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(`Resend API failed (${response.status}): ${errorText.slice(0, 200)}`);
    }
  }
}

/**
 * Selects the configured transactional email provider based on environment configuration.
 */
export function createDefaultAuthMailer(): AuthMailer {
  if (env.EMAIL_PROVIDER === "resend" && env.RESEND_API_KEY) {
    return new ResendAuthMailer(env.RESEND_API_KEY, env.EMAIL_FROM, env.APP_BASE_URL);
  }
  return new LogOnlyAuthMailer();
}

export interface CapturedAuthEmail {
  kind: "verification" | "password_reset";
  email: string;
  token: string;
}

/**
 * In-memory mailer for automated tests to inspect generated verification and reset tokens.
 */
export class InMemoryAuthMailer implements AuthMailer {
  public readonly sent: CapturedAuthEmail[] = [];

  async sendVerificationEmail(email: string, token: string): Promise<void> {
    this.sent.push({ kind: "verification", email, token });
  }

  async sendPasswordResetEmail(email: string, token: string): Promise<void> {
    this.sent.push({ kind: "password_reset", email, token });
  }

  clear(): void {
    this.sent.length = 0;
  }
}
