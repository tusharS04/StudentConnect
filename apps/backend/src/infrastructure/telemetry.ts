import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { NodeSDK } from "@opentelemetry/sdk-node";
import * as Sentry from "@sentry/node";
import { env } from "../config/env.js";
import { logger } from "../shared/logger.js";

export interface TelemetryOptions {
  serviceName?: string;
  otlpEndpoint?: string;
  sentryDsn?: string;
  environment?: string;
  forceEnableInTest?: boolean;
}

export interface TelemetryHandle {
  otelEnabled: boolean;
  sentryEnabled: boolean;
  shutdown(): Promise<void>;
}

let activeSdk: NodeSDK | null = null;
let sentryInitialized = false;

/**
 * Initializes OpenTelemetry OTLP trace export and Sentry error tracking when configured.
 */
export function initTelemetry(options: TelemetryOptions = {}): TelemetryHandle {
  const environment = options.environment ?? env.NODE_ENV;
  const serviceName = options.serviceName ?? env.OTEL_SERVICE_NAME;
  const otlpEndpoint = options.otlpEndpoint ?? env.OTEL_EXPORTER_OTLP_ENDPOINT;
  const sentryDsn = options.sentryDsn ?? env.SENTRY_DSN;

  const allowRuntime = options.forceEnableInTest || environment !== "test";
  let otelEnabled = false;
  let sentryEnabled = false;

  if (allowRuntime && otlpEndpoint && !activeSdk) {
    try {
      const traceExporter = new OTLPTraceExporter({ url: otlpEndpoint });
      const sdk = new NodeSDK({
        serviceName,
        traceExporter,
      });
      sdk.start();
      activeSdk = sdk;
      otelEnabled = true;
      logger.info({ serviceName, otlpEndpoint }, "OpenTelemetry SDK initialized");
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "Failed to start OpenTelemetry SDK; continuing without trace export",
      );
    }
  }

  if (allowRuntime && sentryDsn && !sentryInitialized) {
    try {
      Sentry.init({
        dsn: sentryDsn,
        environment,
        tracesSampleRate: 0.1,
      });
      sentryInitialized = true;
      sentryEnabled = true;
      logger.info({ environment }, "Sentry error tracking initialized");
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "Failed to initialize Sentry; continuing with structured Pino logs only",
      );
    }
  }

  return {
    otelEnabled,
    sentryEnabled,
    async shutdown() {
      if (activeSdk) {
        const sdkToClose = activeSdk;
        activeSdk = null;
        await sdkToClose.shutdown().catch(() => undefined);
      }
      if (sentryInitialized) {
        sentryInitialized = false;
        await Sentry.close(2000).catch(() => undefined);
      }
    },
  };
}

/**
 * Forwards unexpected server exceptions to Sentry when initialized.
 */
export function captureServerException(err: unknown, context?: Record<string, unknown>): void {
  if (!sentryInitialized) {
    return;
  }
  Sentry.withScope((scope) => {
    if (context) {
      scope.setContext("request", context);
    }
    Sentry.captureException(err);
  });
}
