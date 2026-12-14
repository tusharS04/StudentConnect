import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { InMemoryAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import { ConnectionRequestModel } from "../src/modules/connections/connections.models.js";
import { BlockModel, ReportModel } from "../src/modules/moderation/moderation.models.js";
import { StudentProfileModel } from "../src/modules/users/users.models.js";

describe("Phase 3 — Discovery and connections", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const app = createApp({ authMailer: mailer });

  async function registerStudent(
    email: string,
    displayName: string,
    extras: {
      institutionId?: string;
      course?: string;
      studyYear?: number;
      city?: string;
      interests?: string[];
      cityVisibility?: "public" | "connections" | "private";
    } = {},
  ) {
    const reg = await request(app).post("/api/v1/auth/register").send({
      email,
      password: "Password123!",
      displayName,
      institutionId: extras.institutionId,
      city: extras.city,
    });
    expect(reg.status).toBe(201);
    const token = reg.body.data.accessToken as string;
    const userId = reg.body.data.user.id as string;

    if (extras.course || extras.studyYear || extras.interests || extras.cityVisibility) {
      const patch = await request(app)
        .patch("/api/v1/me/profile")
        .set("Authorization", `Bearer ${token}`)
        .send({
          course: extras.course,
          studyYear: extras.studyYear,
          interests: extras.interests,
          visibility: extras.cityVisibility ? { city: extras.cityVisibility } : undefined,
        });
      expect(patch.status).toBe(200);
    }

    return { token, userId };
  }

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      UserModel.syncIndexes(),
      RefreshSessionModel.syncIndexes(),
      ActionTokenModel.syncIndexes(),
      StudentProfileModel.syncIndexes(),
      ConnectionRequestModel.syncIndexes(),
      BlockModel.syncIndexes(),
      ReportModel.syncIndexes(),
    ]);
  }, 60_000);

  afterEach(async () => {
    mailer.clear();
    await Promise.all([
      UserModel.deleteMany({}),
      RefreshSessionModel.deleteMany({}),
      ActionTokenModel.deleteMany({}),
      StudentProfileModel.deleteMany({}),
      ConnectionRequestModel.deleteMany({}),
      BlockModel.deleteMany({}),
      ReportModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it("discovers students with filters, cursor pagination, and city visibility protection", async () => {
    const unauth = await request(app).get("/api/v1/students");
    expect(unauth.status).toBe(401);

    const viewer = await registerStudent("viewer@uni.edu", "Viewer", {
      institutionId: "iit-delhi",
      city: "New Delhi",
    });
    const publicPeer = await registerStudent("pub@uni.edu", "Public Peer", {
      institutionId: "iit-delhi",
      course: "B.Tech CSE",
      studyYear: 3,
      city: "Mumbai",
      interests: ["Backend", "Systems"],
      cityVisibility: "public",
    });
    const privateCityPeer = await registerStudent("priv@uni.edu", "Private City Peer", {
      institutionId: "iit-delhi",
      course: "B.Tech CSE",
      studyYear: 3,
      city: "Mumbai",
      interests: ["backend"],
      cityVisibility: "connections",
    });

    // Self is excluded; publicPeer is found with city filter, privateCityPeer is NOT leaked by city filter
    const byCity = await request(app)
      .get("/api/v1/students?city=Mumbai")
      .set("Authorization", `Bearer ${viewer.token}`);
    expect(byCity.status).toBe(200);
    expect(byCity.body.data).toHaveLength(1);
    expect(byCity.body.data[0].userId).toBe(publicPeer.userId);
    expect(byCity.body.data[0].city).toBe("Mumbai");

    // Searching by interest returns both, with privateCityPeer's city masked as null
    const byInterest = await request(app)
      .get("/api/v1/students?interest=backend&limit=1")
      .set("Authorization", `Bearer ${viewer.token}`);
    expect(byInterest.status).toBe(200);
    expect(byInterest.body.data).toHaveLength(1);
    expect(byInterest.body.page.hasMore).toBe(true);

    const page2 = await request(app)
      .get(`/api/v1/students?interest=backend&limit=1&cursor=${byInterest.body.page.nextCursor}`)
      .set("Authorization", `Bearer ${viewer.token}`);
    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.page.hasMore).toBe(false);

    const allPeers = [...byInterest.body.data, ...page2.body.data] as Array<{
      userId: string;
      city: string | null;
    }>;
    const privItem = allPeers.find((p) => p.userId === privateCityPeer.userId);
    expect(privItem?.city).toBeNull();
  });

  it("enforces connection request lifecycle and role/ownership authorization", async () => {
    const alice = await registerStudent("alice3@uni.edu", "Alice", {
      city: "Pune",
      cityVisibility: "connections",
    });
    const bob = await registerStudent("bob3@uni.edu", "Bob", {
      city: "Bengaluru",
      cityVisibility: "connections",
    });
    const charlie = await registerStudent("charlie3@uni.edu", "Charlie");

    // Cannot request self
    const selfReq = await request(app)
      .post("/api/v1/connections/requests")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ recipientId: alice.userId });
    expect(selfReq.status).toBe(400);

    // Alice sends request to Bob
    const sendRes = await request(app)
      .post("/api/v1/connections/requests")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ recipientId: bob.userId });
    expect(sendRes.status).toBe(201);
    const reqId = sendRes.body.data.request.id as string;

    // Requester (Alice) and third party (Charlie) cannot accept or reject
    const aliceAccept = await request(app)
      .post(`/api/v1/connections/requests/${reqId}/accept`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceAccept.status).toBe(403);

    const charlieReject = await request(app)
      .post(`/api/v1/connections/requests/${reqId}/reject`)
      .set("Authorization", `Bearer ${charlie.token}`);
    expect(charlieReject.status).toBe(403);

    // Recipient (Bob) cannot cancel Alice's outgoing request
    const bobCancel = await request(app)
      .delete(`/api/v1/connections/requests/${reqId}`)
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobCancel.status).toBe(403);

    // Alice cancels, then re-sends
    const aliceCancel = await request(app)
      .delete(`/api/v1/connections/requests/${reqId}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceCancel.status).toBe(200);
    expect(aliceCancel.body.data.request.status).toBe("cancelled");

    const resendRes = await request(app)
      .post("/api/v1/connections/requests")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ recipientId: bob.userId });
    expect(resendRes.status).toBe(201);
    const newReqId = resendRes.body.data.request.id as string;

    // Check incoming/outgoing lists
    const bobIncoming = await request(app)
      .get("/api/v1/connections/requests/incoming")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobIncoming.body.data).toHaveLength(1);

    const aliceOutgoing = await request(app)
      .get("/api/v1/connections/requests/outgoing")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceOutgoing.body.data).toHaveLength(1);

    // Bob accepts -> both appear in /connections and now see each other's connections-only city
    const acceptRes = await request(app)
      .post(`/api/v1/connections/requests/${newReqId}/accept`)
      .set("Authorization", `Bearer ${bob.token}`);
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.request.status).toBe("accepted");

    const aliceConns = await request(app)
      .get("/api/v1/connections")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceConns.status).toBe(200);
    expect(aliceConns.body.data).toHaveLength(1);
    expect(aliceConns.body.data[0].profile.city).toBe("Bengaluru");

    // Discovery city filter now matches Bob for Alice since they are connected
    const discoverBobByCity = await request(app)
      .get("/api/v1/students?city=Bengaluru")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(discoverBobByCity.body.data).toHaveLength(1);
    expect(discoverBobByCity.body.data[0].userId).toBe(bob.userId);
  });

  it("prevents duplicate or contradictory requests under concurrent bidirectional sends", async () => {
    const alice = await registerStudent("concur-a@uni.edu", "Concurrent A");
    const bob = await registerStudent("concur-b@uni.edu", "Concurrent B");

    const [resA, resB] = await Promise.all([
      request(app)
        .post("/api/v1/connections/requests")
        .set("Authorization", `Bearer ${alice.token}`)
        .send({ recipientId: bob.userId }),
      request(app)
        .post("/api/v1/connections/requests")
        .set("Authorization", `Bearer ${bob.token}`)
        .send({ recipientId: alice.userId }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const totalDocs = await ConnectionRequestModel.countDocuments({});
    expect(totalDocs).toBe(1);
  });

  it("prevents blocked users from discovering or interacting via connections", async () => {
    const alice = await registerStudent("blk-a@uni.edu", "Blocked A");
    const bob = await registerStudent("blk-b@uni.edu", "Blocked B");

    // Alice sends request to Bob, then Bob blocks Alice
    const reqRes = await request(app)
      .post("/api/v1/connections/requests")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ recipientId: bob.userId });
    expect(reqRes.status).toBe(201);
    const reqId = reqRes.body.data.request.id as string;

    const blockRes = await request(app)
      .post("/api/v1/blocks")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({ blockedUserId: alice.userId });
    expect(blockRes.status).toBe(201);

    // Neither discovers the other
    const aliceDiscover = await request(app)
      .get("/api/v1/students")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceDiscover.body.data).toHaveLength(0);

    // Blocked request is excluded from incoming/outgoing and cannot be accepted
    const bobIncoming = await request(app)
      .get("/api/v1/connections/requests/incoming")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobIncoming.body.data).toHaveLength(0);

    const acceptBlocked = await request(app)
      .post(`/api/v1/connections/requests/${reqId}/accept`)
      .set("Authorization", `Bearer ${bob.token}`);
    expect(acceptBlocked.status).toBe(403);

    // New request in either direction is blocked
    const newReq = await request(app)
      .post("/api/v1/connections/requests")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({ recipientId: alice.userId });
    expect(newReq.status).toBe(403);
  });
});
