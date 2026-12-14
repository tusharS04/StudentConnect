import type { Server as HttpServer } from "node:http";
import { createAdapter } from "@socket.io/redis-adapter";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { env } from "../config/env.js";
import { verifyAccessToken } from "../modules/auth/auth.crypto.js";
import type { AuthRepository } from "../modules/auth/auth.repository.js";
import type {
  MessageDto,
  MessagingRealtimePublisher,
  MessagingService,
} from "../modules/messaging/messaging.service.js";
import { logger } from "../shared/logger.js";
import type { CacheAdapter } from "./cache.js";
import { createRedisConnection } from "./redis.js";

export interface SocketGatewayDeps {
  corsOrigin: string;
  redisUrl?: string;
  authRepo: AuthRepository;
  messagingService: MessagingService;
  shouldShowOnlineStatus?: (userId: string) => Promise<boolean>;
  getPresencePeerIds?: (userId: string) => Promise<string[]>;
  cache?: CacheAdapter;
}

export interface SocketGateway {
  io: SocketIOServer;
  publisher: MessagingRealtimePublisher;
  close(): Promise<void>;
}

interface JoinRoomAck {
  ok: boolean;
  error?: string;
}

function extractSocketToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim().length > 0) {
    return authToken.replace(/^Bearer\s+/i, "").trim();
  }
  const header = socket.handshake.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim();
  }
  return null;
}

/**
 * Initializes the Socket.IO real-time gateway with JWT handshake auth, room authorization, and optional Redis adapter.
 */
export async function createSocketGateway(
  httpServer: HttpServer,
  deps: SocketGatewayDeps,
): Promise<SocketGateway> {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: deps.corsOrigin,
      credentials: true,
    },
  });

  const redisClients: Array<{ quit: () => Promise<unknown> }> = [];
  if (deps.redisUrl && env.NODE_ENV !== "test") {
    try {
      const pubClient = createRedisConnection(deps.redisUrl);
      const subClient = createRedisConnection(deps.redisUrl);
      await Promise.all([pubClient.connect(), subClient.connect()]);
      io.adapter(createAdapter(pubClient, subClient));
      redisClients.push(pubClient, subClient);
      logger.info("Socket.IO Redis adapter configured");
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "Could not configure Socket.IO Redis adapter; continuing with single-instance adapter",
      );
    }
  }

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        next(new Error("UNAUTHORIZED"));
        return;
      }

      const payload = verifyAccessToken(token);
      const user = await deps.authRepo.findUserById(payload.sub);
      if (!user || user.status !== "active") {
        next(new Error("UNAUTHORIZED"));
        return;
      }

      socket.data.userId = user._id.toString();
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(`user:${userId}`);

    void (async () => {
      try {
        const showOnline = deps.shouldShowOnlineStatus
          ? await deps.shouldShowOnlineStatus(userId)
          : true;
        socket.data.announcePresence = showOnline;
        if (!showOnline) {
          return;
        }
        const seenAt = new Date().toISOString();
        await deps.cache?.setJson(
          `sc:v1:presence:${userId}`,
          { online: true, lastSeenAt: seenAt },
          120,
        );
        const peerIds = deps.getPresencePeerIds ? await deps.getPresencePeerIds(userId) : [];
        const rooms = [`user:${userId}`, ...peerIds.map((id) => `user:${id}`)];
        io.to(rooms).emit("presence:update", { userId, online: true, lastSeenAt: seenAt });
      } catch {
        // Presence update failures must not affect socket transport.
      }
    })();

    socket.on(
      "conversation:join",
      async (conversationId: unknown, ack?: (res: JoinRoomAck) => void) => {
        if (typeof conversationId !== "string") {
          ack?.({ ok: false, error: "INVALID_CONVERSATION_ID" });
          return;
        }
        const allowed = await deps.messagingService.authorizeRoomJoin(conversationId, userId);
        if (!allowed) {
          ack?.({ ok: false, error: "FORBIDDEN" });
          return;
        }
        await socket.join(`conversation:${conversationId}`);
        ack?.({ ok: true });
      },
    );

    socket.on("conversation:leave", (conversationId: unknown) => {
      if (typeof conversationId === "string") {
        void socket.leave(`conversation:${conversationId}`);
      }
    });

    socket.on("typing:start", (conversationId: unknown) => {
      if (
        typeof conversationId === "string" &&
        socket.rooms.has(`conversation:${conversationId}`)
      ) {
        socket.to(`conversation:${conversationId}`).emit("typing:start", {
          conversationId,
          userId,
        });
      }
    });

    socket.on("typing:stop", (conversationId: unknown) => {
      if (
        typeof conversationId === "string" &&
        socket.rooms.has(`conversation:${conversationId}`)
      ) {
        socket.to(`conversation:${conversationId}`).emit("typing:stop", {
          conversationId,
          userId,
        });
      }
    });

    socket.on("disconnect", async () => {
      if (!socket.data.announcePresence) {
        return;
      }
      try {
        const remaining = await io.in(`user:${userId}`).fetchSockets();
        if (remaining.length > 0) {
          return;
        }
        const seenAt = new Date().toISOString();
        await deps.cache?.del(`sc:v1:presence:${userId}`);
        const peerIds = deps.getPresencePeerIds ? await deps.getPresencePeerIds(userId) : [];
        const rooms = [`user:${userId}`, ...peerIds.map((id) => `user:${id}`)];
        io.to(rooms).emit("presence:update", { userId, online: false, lastSeenAt: seenAt });
      } catch {
        // Ignore disconnect presence cleanup errors.
      }
    });
  });

  const publisher: MessagingRealtimePublisher = {
    emitNewMessage(participantIds: string[], conversationId: string, message: MessageDto) {
      const rooms = [`conversation:${conversationId}`, ...participantIds.map((id) => `user:${id}`)];
      io.to(rooms).emit("message:new", { message });
    },
    emitMessageRead(participantIds, conversationId, payload) {
      const rooms = [`conversation:${conversationId}`, ...participantIds.map((id) => `user:${id}`)];
      io.to(rooms).emit("message:read", payload);
    },
    emitConversationUpdated(participantIds, payload) {
      io.to(participantIds.map((id) => `user:${id}`)).emit("conversation:updated", payload);
    },
  };

  deps.messagingService.setRealtimePublisher(publisher);

  return {
    io,
    publisher,
    async close() {
      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });
      await Promise.all(redisClients.map((c) => c.quit().catch(() => undefined)));
    },
  };
}
