import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import {
  AccommodationEnquiryModel,
  AccommodationListingModel,
} from "../src/modules/accommodation/accommodation.models.js";
import { InMemoryAuthMailer } from "../src/modules/auth/auth.mailer.js";
import {
  ActionTokenModel,
  RefreshSessionModel,
  UserModel,
} from "../src/modules/auth/auth.models.js";
import { BlockModel, ReportModel } from "../src/modules/moderation/moderation.models.js";
import { StudentProfileModel } from "../src/modules/users/users.models.js";

describe("Phase 7 — Accommodation & roommate discovery", () => {
  let mongoServer: MongoMemoryServer;
  const mailer = new InMemoryAuthMailer();
  const app = createApp({ authMailer: mailer });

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

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      UserModel.syncIndexes(),
      RefreshSessionModel.syncIndexes(),
      ActionTokenModel.syncIndexes(),
      StudentProfileModel.syncIndexes(),
      AccommodationListingModel.syncIndexes(),
      AccommodationEnquiryModel.syncIndexes(),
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
      AccommodationListingModel.deleteMany({}),
      AccommodationEnquiryModel.deleteMany({}),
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

  it("conceals private exactAddress and raw geo coordinates from public list and non-owner detail", async () => {
    const owner = await registerUser("acc-owner@uni.edu", "Owner");
    const student = await registerUser("acc-seeker@uni.edu", "Seeker");

    const createRes = await request(app)
      .post("/api/v1/accommodation")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        posterRole: "owner",
        listingType: "shared_room",
        title: "Sunlit Shared Room near Metro",
        description: "Fully furnished shared room with study desk and balcony.",
        rentMinor: 1100000,
        depositMinor: 2200000,
        city: "New Delhi",
        area: "Hauz Khas",
        exactAddress: "Flat 402, Rose Villa, Lane 7",
        geo: { longitude: 77.2066, latitude: 28.5494 },
        availableFrom: "2027-01-15",
        occupancy: 2,
        amenities: ["WiFi", "AC", "wifi"],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.listing.exactAddress).toBe("Flat 402, Rose Villa, Lane 7");
    expect(createRes.body.data.listing.geo).toBeUndefined();
    expect(createRes.body.data.listing.amenities).toEqual(["wifi", "ac"]);
    const listingId = createRes.body.data.listing.id as string;

    // Public list omits exactAddress even when fetched by owner or anonymous user
    const listRes = await request(app)
      .get("/api/v1/accommodation?city=new%20delhi")
      .set("Authorization", `Bearer ${student.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].area).toBe("Hauz Khas");
    expect(listRes.body.data[0].exactAddress).toBeUndefined();
    expect(listRes.body.data[0].geo).toBeUndefined();

    // Non-owner detail omits exactAddress
    const otherDetail = await request(app)
      .get(`/api/v1/accommodation/${listingId}`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(otherDetail.status).toBe(200);
    expect(otherDetail.body.data.listing.exactAddress).toBeUndefined();

    // Owner detail retains exactAddress
    const ownerDetail = await request(app)
      .get(`/api/v1/accommodation/${listingId}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(ownerDetail.status).toBe(200);
    expect(ownerDetail.body.data.listing.exactAddress).toBe("Flat 402, Rose Villa, Lane 7");
  });

  it("filters by city, budget, date, type, and amenities using compound indexes", async () => {
    const owner = await registerUser("acc-idx@uni.edu", "Host");

    await request(app)
      .post("/api/v1/accommodation")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        posterRole: "roommate_seeker",
        listingType: "looking_for_roommate",
        title: "Looking for 1 Roommate in Koramangala",
        description: "Quiet 2BHK apartment 10 mins from campus shuttle.",
        rentMinor: 1200000,
        city: "Bengaluru",
        area: "Koramangala",
        availableFrom: "2027-01-10",
        occupancy: 2,
        amenities: ["wifi", "laundry"],
      });

    await request(app)
      .post("/api/v1/accommodation")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        posterRole: "broker",
        listingType: "room",
        title: "Luxury Studio",
        description: "Expensive private studio apartment available next month.",
        rentMinor: 3500000,
        city: "Bengaluru",
        area: "Indiranagar",
        availableFrom: "2027-03-01",
        occupancy: 1,
        amenities: ["ac"],
      });

    const filtered = await request(app).get(
      "/api/v1/accommodation?city=bengaluru&maxRentMinor=1500000&availableBy=2027-01-20&amenity=wifi&posterRole=roommate_seeker",
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].title).toBe("Looking for 1 Roommate in Koramangala");

    // Verify compound index usage for city + budget + date filter
    const explain = (await AccommodationListingModel.find({
      status: "active",
      moderationStatus: "visible",
      city: "bengaluru",
      rentMinor: { $lte: 1500000 },
      availableFrom: { $lte: new Date("2027-01-20") },
    }).explain("executionStats")) as unknown as {
      queryPlanner?: { winningPlan?: unknown };
    };
    const planText = JSON.stringify(explain.queryPlanner?.winningPlan ?? {});
    expect(planText).toContain("IXSCAN");
    expect(planText).not.toContain("COLLSCAN");
  });

  it("enforces owner-only edits, enquiries, scam reporting, and block boundaries", async () => {
    const owner = await registerUser("acc-own2@uni.edu", "Owner 2");
    const student = await registerUser("acc-stu2@uni.edu", "Student 2");

    const created = await request(app)
      .post("/api/v1/accommodation")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        posterRole: "owner",
        listingType: "room",
        title: "Single Room near North Campus",
        description: "Clean private room with attached washroom and water purifier.",
        rentMinor: 950000,
        city: "Delhi",
        area: "Kamla Nagar",
        availableFrom: "2027-01-05",
        occupancy: 1,
      });
    const listingId = created.body.data.listing.id as string;

    // Non-owner cannot edit
    const forbiddenEdit = await request(app)
      .patch(`/api/v1/accommodation/${listingId}`)
      .set("Authorization", `Bearer ${student.token}`)
      .send({ rentMinor: 100 });
    expect(forbiddenEdit.status).toBe(403);

    // Owner cannot enquire on own listing
    const selfEnquiry = await request(app)
      .post(`/api/v1/accommodation/${listingId}/enquiries`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ message: "Testing self enquiry" });
    expect(selfEnquiry.status).toBe(400);

    // Student sends valid enquiry
    const enquiry = await request(app)
      .post(`/api/v1/accommodation/${listingId}/enquiries`)
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        moveInDate: "2027-01-06",
        message: "Is the room available for a visit this Saturday morning?",
      });
    expect(enquiry.status).toBe(201);

    // Student can report accommodation listing
    const report = await request(app)
      .post("/api/v1/reports")
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        targetType: "accommodation",
        targetId: listingId,
        reason: "Suspected duplicate broker listing",
      });
    expect(report.status).toBe(201);

    // Blocking owner hides listing and prevents further enquiries
    await request(app)
      .post("/api/v1/blocks")
      .set("Authorization", `Bearer ${student.token}`)
      .send({ blockedUserId: owner.userId });

    const hiddenDetail = await request(app)
      .get(`/api/v1/accommodation/${listingId}`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(hiddenDetail.status).toBe(404);

    const blockedEnquiry = await request(app)
      .post(`/api/v1/accommodation/${listingId}/enquiries`)
      .set("Authorization", `Bearer ${student.token}`)
      .send({ message: "Trying to enquire while blocked" });
    expect(blockedEnquiry.status).toBe(403);
  });
});
