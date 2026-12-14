import http from "node:http";
import type { AddressInfo } from "node:net";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createAppBundle } from "../src/app.js";
import { createSocketGateway, type SocketGateway } from "../src/infrastructure/socket.js";
import { InMemoryAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import { ConversationModel, MessageModel } from "../src/modules/messaging/messaging.models.js";
import { BlockModel } from "../src/modules/moderation/moderation.models.js";
import { StudentProfileModel } from "../src/modules/users/users.models.js";

describe("Phase 5 — Real-time messaging", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const { app, authRepo, messagingService } = createAppBundle({ authMailer: mailer });
  let httpServer: http.Server;
  let socketGateway: SocketGateway;
  let baseUrl: string;

  async function registerUser(email: string, displayName: string) {
    const res = await request(app).post("/api/v1/auth/register").send({
      email,
      password: "Password123!",
      displayName,
    });
    expect(res.status).toBe(201);
    return {
      token: res.body.data.accessToken as string,
      userId: res.body.data.user.id as string,
    };
  }

  function connectSocket(token?: string): ClientSocket {
    return ioClient(baseUrl, {
      transports: ["websocket"],
      auth: token ? { token } : undefined,
      forceNew: true,
    });
  }

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      UserModel.syncIndexes(),
      RefreshSessionModel.syncIndexes(),
      ActionTokenModel.syncIndexes(),
      StudentProfileModel.syncIndexes(),
      ConversationModel.syncIndexes(),
      MessageModel.syncIndexes(),
      BlockModel.syncIndexes(),
    ]);

    httpServer = http.createServer(app);
    socketGateway = await createSocketGateway(httpServer, {
      corsOrigin: "*",
      authRepo,
      messagingService,
    });
    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }, 60_000);

  afterEach(async () => {
    mailer.clear();
    await Promise.all([
      UserModel.deleteMany({}),
      RefreshSessionModel.deleteMany({}),
      ActionTokenModel.deleteMany({}),
      StudentProfileModel.deleteMany({}),
      ConversationModel.deleteMany({}),
      MessageModel.deleteMany({}),
      BlockModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await socketGateway.close();
    if (httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("enforces conversation authorization, idempotent sends, read cursors, and block boundaries", async () => {
    const alice = await registerUser("alice5@uni.edu", "Alice");
    const bob = await registerUser("bob5@uni.edu", "Bob");
    const charlie = await registerUser("charlie5@uni.edu", "Charlie");

    // Create canonical 1:1 conversation
    const convA = await request(app)
      .post("/api/v1/conversations")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ participantId: bob.userId });
    expect(convA.status).toBe(201);
    const convId = convA.body.data.conversation.id as string;

    const convB = await request(app)
      .post("/api/v1/conversations")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({ participantId: alice.userId });
    expect(convB.body.data.conversation.id).toBe(convId);

    // Non-participant Charlie is forbidden
    const charlieMsgs = await request(app)
      .get(`/api/v1/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${charlie.token}`);
    expect(charlieMsgs.status).toBe(403);

    const charlieSend = await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${charlie.token}`)
      .send({ body: "Intrusion", clientMessageId: "c-1" });
    expect(charlieSend.status).toBe(403);

    // Alice sends message with clientMessageId; duplicate send returns same message idempotently
    const send1 = await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ body: "Hey Bob!", clientMessageId: "client-msg-1" });
    expect(send1.status).toBe(201);
    expect(send1.body.data.deduplicated).toBe(false);

    const sendDup = await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ body: "Hey Bob!", clientMessageId: "client-msg-1" });
    expect(sendDup.status).toBe(200);
    expect(sendDup.body.data.deduplicated).toBe(true);
    expect(sendDup.body.data.message.id).toBe(send1.body.data.message.id);
    expect(await MessageModel.countDocuments({ conversationId: convId })).toBe(1);

    // Bob sees unreadCount = 1, then marks read -> unreadCount = 0
    const bobConvsBefore = await request(app)
      .get("/api/v1/conversations")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobConvsBefore.body.data[0].unreadCount).toBe(1);

    const readRes = await request(app)
      .post(`/api/v1/conversations/${convId}/read`)
      .set("Authorization", `Bearer ${bob.token}`)
      .send({});
    expect(readRes.status).toBe(200);

    const bobConvsAfter = await request(app)
      .get("/api/v1/conversations")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobConvsAfter.body.data[0].unreadCount).toBe(0);

    // Blocking prevents further messages
    await request(app)
      .post("/api/v1/blocks")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({ blockedUserId: alice.userId });

    const blockedSend = await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ body: "Blocked?", clientMessageId: "client-msg-2" });
    expect(blockedSend.status).toBe(403);
  });

  it("rejects unauthorized socket connections/room joins and syncs missed history after reconnect", async () => {
    const alice = await registerUser("sock-a@uni.edu", "Socket Alice");
    const bob = await registerUser("sock-b@uni.edu", "Socket Bob");
    const charlie = await registerUser("sock-c@uni.edu", "Socket Charlie");

    const convRes = await request(app)
      .post("/api/v1/conversations")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ participantId: bob.userId });
    const convId = convRes.body.data.conversation.id as string;

    // 1. Unauthenticated socket is rejected
    const unauthSocket = connectSocket();
    await new Promise<void>((resolve) => {
      unauthSocket.on("connect_error", (err) => {
        expect(err.message).toBe("UNAUTHORIZED");
        unauthSocket.disconnect();
        resolve();
      });
    });

    // 2. Charlie cannot join Alice-Bob conversation room
    const charlieSocket = connectSocket(charlie.token);
    await new Promise<void>((resolve) => {
      charlieSocket.on("connect", () => resolve());
    });
    const charlieJoinAck = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      charlieSocket.emit("conversation:join", convId, (ack: { ok: boolean; error?: string }) =>
        resolve(ack),
      );
    });
    expect(charlieJoinAck).toEqual({ ok: false, error: "FORBIDDEN" });

    let charlieReceived = 0;
    charlieSocket.on("message:new", () => {
      charlieReceived += 1;
    });

    // 3. Bob connects, joins room, and receives live message:new
    const bobSocket = connectSocket(bob.token);
    await new Promise<void>((resolve) => {
      bobSocket.on("connect", () => resolve());
    });
    const bobJoinAck = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      bobSocket.emit("conversation:join", convId, (ack: { ok: boolean; error?: string }) =>
        resolve(ack),
      );
    });
    expect(bobJoinAck).toEqual({ ok: true });

    const liveEventPromise = new Promise<{ message: { id: string; cursor: string; body: string } }>(
      (resolve) => {
        bobSocket.once("message:new", (payload) => resolve(payload));
      },
    );

    await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ body: "Live message 1", clientMessageId: "live-1" });

    const liveEvent = await liveEventPromise;
    expect(liveEvent.message.body).toBe("Live message 1");
    expect(charlieReceived).toBe(0);

    // 4. Bob goes offline; Alice sends 2 messages while Bob is disconnected
    bobSocket.disconnect();
    charlieSocket.disconnect();

    await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ body: "Offline missed 2", clientMessageId: "live-2" });
    await request(app)
      .post(`/api/v1/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ body: "Offline missed 3", clientMessageId: "live-3" });

    // 5. Bob reconnects and fetches missed history using last seen cursor
    const bobReconnect = connectSocket(bob.token);
    await new Promise<void>((resolve) => {
      bobReconnect.on("connect", () => resolve());
    });

    const missedRes = await request(app)
      .get(`/api/v1/conversations/${convId}/messages?afterCursor=${liveEvent.message.cursor}`)
      .set("Authorization", `Bearer ${bob.token}`);
    expect(missedRes.status).toBe(200);
    expect(missedRes.body.data.map((m: { body: string }) => m.body)).toEqual([
      "Offline missed 2",
      "Offline missed 3",
    ]);

    bobReconnect.disconnect();
  });
});
