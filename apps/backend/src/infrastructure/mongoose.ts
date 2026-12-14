import mongoose from "mongoose";
import { logger } from "../shared/logger.js";

export type DatabaseStatus = "disconnected" | "connected" | "connecting" | "disconnecting";

const READY_STATE_MAP: Record<number, DatabaseStatus> = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

/**
 * Connects Mongoose to MongoDB with sensible timeouts for local and production environments.
 */
export async function connectDatabase(uri: string): Promise<void> {
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });
  logger.info({ dbName: mongoose.connection.name }, "Connected to MongoDB");
}

/**
 * Gracefully closes the active Mongoose connection if open.
 */
export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info("Disconnected from MongoDB");
  }
}

/**
 * Returns the current Mongoose connection status label.
 */
export function getDatabaseStatus(): DatabaseStatus {
  return READY_STATE_MAP[mongoose.connection.readyState] ?? "disconnected";
}
