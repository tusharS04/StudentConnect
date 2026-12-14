import { Worker, type Job } from "bullmq";
import type { Redis } from "ioredis";
import {
  JOB_QUEUE_NAME,
  redactJobPayloadForAudit,
  type EmailJobPayload,
  type JobName,
  type JobPayloadMap,
  type NotificationJobPayload,
  type PaymentReconcileJobPayload,
} from "../infrastructure/queue.js";
import type { AuthMailer } from "../modules/auth/auth.mailer.js";
import type { NotificationsService } from "../modules/notifications/notifications.service.js";
import { logger } from "../shared/logger.js";

export interface JobProcessorDeps {
  authMailer: AuthMailer;
  notificationsService: NotificationsService;
  reconcileStaleOrders?: (
    staleMinutes: number,
  ) => Promise<{ checked: number; paid: number; failed: number; unchanged: number }>;
}

/**
 * Executes a single background job idempotently.
 */
export async function processBackgroundJob<K extends JobName>(
  name: K,
  payload: JobPayloadMap[K],
  deps: JobProcessorDeps,
): Promise<void> {
  if (name === "email:verification") {
    const { email, token } = payload as EmailJobPayload;
    await deps.authMailer.sendVerificationEmail(email, token);
    return;
  }

  if (name === "email:password_reset") {
    const { email, token } = payload as EmailJobPayload;
    await deps.authMailer.sendPasswordResetEmail(email, token);
    return;
  }

  if (name === "notification:dispatch") {
    const notif = payload as NotificationJobPayload;
    await deps.notificationsService.createNotificationIdempotent(notif);
    return;
  }

  if (name === "payment:reconcile") {
    if (!deps.reconcileStaleOrders) {
      return;
    }
    const { staleMinutes } = payload as PaymentReconcileJobPayload;
    const summary = await deps.reconcileStaleOrders(staleMinutes);
    logger.info(summary, "Completed scheduled stale payment reconciliation");
    return;
  }

  throw new Error(`Unsupported job name: ${String(name)}`);
}

/**
 * Executes a job with bounded exponential retries and records dead-lettered failures in MongoDB.
 */
export async function executeJobWithRetry<K extends JobName>(
  name: K,
  payload: JobPayloadMap[K],
  dedupeKey: string,
  deps: JobProcessorDeps,
  options: { maxAttempts?: number; baseDelayMs?: number } = {},
): Promise<void> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 10;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await processBackgroundJob(name, payload, deps);
      return;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        const delay = baseDelayMs * 2 ** (attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  const errorMessage = lastError instanceof Error ? lastError.message : String(lastError);
  await deps.notificationsService.recordFailedJob({
    queueName: JOB_QUEUE_NAME,
    jobName: name,
    jobId: dedupeKey,
    dedupeKey,
    payloadSummary: redactJobPayloadForAudit(name, payload),
    errorMessage,
    attemptsMade: maxAttempts,
    failedAt: new Date(),
  });
  throw lastError;
}

/**
 * Creates a BullMQ worker consuming background jobs and persisting exhausted failures.
 */
export function createBullMQWorker(connection: Redis, deps: JobProcessorDeps): Worker {
  const worker = new Worker(
    JOB_QUEUE_NAME,
    async (job: Job) => {
      await processBackgroundJob(job.name as JobName, job.data, deps);
    },
    {
      connection,
      concurrency: 5,
    },
  );

  worker.on("failed", async (job, err) => {
    if (!job) {
      return;
    }
    const maxAttempts = job.opts.attempts ?? 1;
    logger.warn(
      {
        jobId: job.id,
        jobName: job.name,
        attemptsMade: job.attemptsMade,
        maxAttempts,
        err: err.message,
      },
      "Background job attempt failed",
    );

    if (job.attemptsMade >= maxAttempts) {
      await deps.notificationsService
        .recordFailedJob({
          queueName: JOB_QUEUE_NAME,
          jobName: job.name,
          jobId: String(job.id ?? "unknown"),
          dedupeKey: String(job.id ?? "unknown"),
          payloadSummary: redactJobPayloadForAudit(job.name as JobName, job.data),
          errorMessage: err.message,
          attemptsMade: job.attemptsMade,
          failedAt: new Date(),
        })
        .catch((recordErr) => {
          logger.error({ err: recordErr }, "Failed to record dead-lettered job");
        });
    }
  });

  return worker;
}
