import { Router } from "express";
import { metricsRegistry } from "../../infrastructure/metrics.js";
import { getDatabaseStatus } from "../../infrastructure/mongoose.js";
import { sendSuccess } from "../../shared/response.js";

export interface HealthReport {
  status: "ok" | "degraded";
  service: string;
  database: ReturnType<typeof getDatabaseStatus>;
  uptimeSeconds: number;
  timestamp: string;
}

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  const database = getDatabaseStatus();
  const report: HealthReport = {
    status: database === "connected" ? "ok" : "degraded",
    service: "studentconnect-api",
    database,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };

  sendSuccess(res, report);
});

healthRouter.get("/ready", (_req, res) => {
  const database = getDatabaseStatus();
  const ready = database === "connected";
  const report: HealthReport = {
    status: ready ? "ok" : "degraded",
    service: "studentconnect-api",
    database,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };

  sendSuccess(res, report, ready ? 200 : 503);
});

export const metricsRouter = Router();

metricsRouter.get("/", (req, res) => {
  const accept = req.header("accept") ?? "";
  if (accept.includes("application/json")) {
    sendSuccess(res, metricsRegistry.getSnapshot());
    return;
  }
  res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
  res.status(200).send(metricsRegistry.toPrometheusText());
});
