import { Queue, type JobsOptions } from "bullmq";
import type { Redis } from "ioredis";
import { logger } from "../shared/logger.js";

export const JOB_QUEUE_NAME = "studentconnect-jobs";

export type JobName =
  "email:verification" | "email:password_reset" | "notification:dispatch" | "payment:reconcile";

export interface EmailJobPayload {
  email: string;
  token: string;
}

export interface NotificationJobPayload {
  recipientId: string;
  type: "connection_request" | "connection_accepted" | "post_helpful" | "system";
  actorId?: string;
  entityType?: "connection_request" | "post" | "user";
  entityId?: string;
  title: string;
  body: string;
  dedupeKey: string;
}

export interface PaymentReconcileJobPayload {
  staleMinutes: number;
}

export type JobPayloadMap = {
  "email:verification": EmailJobPayload;
  "email:password_reset": EmailJobPayload;
  "notification:dispatch": NotificationJobPayload;
  "payment:reconcile": PaymentReconcileJobPayload;
};

/**
 * Exponential backoff with jitter-friendly base delay and preserved failed jobs for inspection.
 */
export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: {
    type: "exponential",
    delay: 1000,
  },
  removeOnComplete: 500,
  removeOnFail: false,
};

export interface JobDispatcher {
  enqueue<K extends JobName>(name: K, payload: JobPayloadMap[K], dedupeKey: string): Promise<void>;
  close?(): Promise<void>;
}

/**
 * Redacts sensitive fields such as email tokens before storing failed-job diagnostics.
 */
export function redactJobPayloadForAudit(
  name: JobName,
  payload: JobPayloadMap[JobName],
): Record<string, unknown> {
  if (name === "email:verification" || name === "email:password_reset") {
    const emailPayload = payload as EmailJobPayload;
    const domain = emailPayload.email.split("@")[1] ?? "unknown";
    return { emailDomain: domain, token: "[REDACTED]" };
  }
  if (name === "payment:reconcile") {
    return { ...(payload as PaymentReconcileJobPayload) };
  }
  return { ...(payload as NotificationJobPayload) };
}

/**
 * BullMQ-backed job dispatcher with graceful degradation fallback when Redis is unreachable.
 */
export class BullMQJobDispatcher implements JobDispatcher {
  private readonly queue: Queue;

  constructor(
    private readonly connection: Redis,
    private readonly fallbackHandler?: <K extends JobName>(
      name: K,
      payload: JobPayloadMap[K],
      dedupeKey: string,
    ) => Promise<void>,
  ) {
    this.queue = new Queue(JOB_QUEUE_NAME, {
      connection,
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
  }

  async enqueue<K extends JobName>(
    name: K,
    payload: JobPayloadMap[K],
    dedupeKey: string,
  ): Promise<void> {
    try {
      await this.queue.add(name, payload, {
        ...DEFAULT_JOB_OPTIONS,
        jobId: dedupeKey,
      });
    } catch (err) {
      logger.warn(
        { jobName: name, dedupeKey, err: err instanceof Error ? err.message : String(err) },
        "BullMQ enqueue failed; falling back to degraded inline execution",
      );
      if (this.fallbackHandler) {
        await this.fallbackHandler(name, payload, dedupeKey);
      }
    }
  }

  async close(): Promise<void> {
    await this.queue.close();
    await this.connection.quit().catch(() => undefined);
  }
}

/**
 * In-process job dispatcher used when Redis is not configured or during isolated integration tests.
 */
export class InlineJobDispatcher implements JobDispatcher {
  constructor(
    private readonly handler: <K extends JobName>(
      name: K,
      payload: JobPayloadMap[K],
      dedupeKey: string,
    ) => Promise<void>,
  ) {}

  async enqueue<K extends JobName>(
    name: K,
    payload: JobPayloadMap[K],
    dedupeKey: string,
  ): Promise<void> {
    await this.handler(name, payload, dedupeKey);
  }
}
