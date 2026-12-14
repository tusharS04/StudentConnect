import { decodeCursor, encodeCursor } from "../../shared/cursor.js";
import { ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors.js";
import type { PageMeta } from "../../shared/response.js";
import type { UserRole } from "../auth/auth.models.js";
import type {
  AccommodationListingDoc,
  AccommodationListingType,
  AccommodationModerationStatus,
  AccommodationPosterRole,
  AccommodationStatus,
} from "./accommodation.models.js";
import { AccommodationRepository } from "./accommodation.repository.js";
import type {
  CreateAccommodationEnquiryInput,
  CreateAccommodationInput,
  ListAccommodationQueryInput,
  UpdateAccommodationInput,
} from "./accommodation.schemas.js";

export interface AccommodationListingDto {
  id: string;
  ownerId: string;
  ownerDisplayName: string | null;
  posterRole: AccommodationPosterRole;
  listingType: AccommodationListingType;
  title: string;
  description: string;
  rentMinor: number;
  depositMinor: number;
  currency: "INR" | "USD";
  city: string;
  area: string;
  exactAddress?: string;
  hasApproxLocation: boolean;
  availableFrom: string;
  occupancy: number;
  amenities: string[];
  imageKeys: string[];
  status: AccommodationStatus;
  moderationStatus: AccommodationModerationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AccommodationExternalReaders {
  findOwnerNamesByIds(userIds: string[]): Promise<Map<string, string>>;
  getBlockedPeerIds(userId: string): Promise<string[]>;
  isBlockedEitherWay(userA: string, userB: string): Promise<boolean>;
}

/**
 * Maps an AccommodationListing document to a DTO while strictly concealing private location details from non-owners.
 */
function toAccommodationDto(
  doc: AccommodationListingDoc,
  ownerDisplayName: string | null,
  includePrivateDetails: boolean,
): AccommodationListingDto {
  const dto: AccommodationListingDto = {
    id: doc._id.toString(),
    ownerId: doc.ownerId.toString(),
    ownerDisplayName,
    posterRole: doc.posterRole,
    listingType: doc.listingType,
    title: doc.title,
    description: doc.description,
    rentMinor: doc.rentMinor,
    depositMinor: doc.depositMinor,
    currency: doc.currency,
    city: doc.city,
    area: doc.area,
    hasApproxLocation: Boolean(doc.geo),
    availableFrom: doc.availableFrom.toISOString(),
    occupancy: doc.occupancy,
    amenities: [...doc.amenities],
    imageKeys: [...doc.imageKeys],
    status: doc.status,
    moderationStatus: doc.moderationStatus,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

  if (includePrivateDetails) {
    dto.exactAddress = doc.exactAddress;
  }

  return dto;
}

/**
 * Application service for room/roommate accommodation listings, search filters, and enquiries.
 */
export class AccommodationService {
  constructor(
    private readonly repo: AccommodationRepository,
    private readonly external: AccommodationExternalReaders,
  ) {}

  async createListing(
    ownerId: string,
    input: CreateAccommodationInput,
  ): Promise<AccommodationListingDto> {
    const doc = await this.repo.create(ownerId, input);
    const names = await this.external.findOwnerNamesByIds([ownerId]);
    return toAccommodationDto(doc, names.get(ownerId) ?? null, true);
  }

  async listListings(
    query: ListAccommodationQueryInput,
    viewerUserId?: string,
  ): Promise<{ items: AccommodationListingDto[]; page: PageMeta }> {
    const cursorPoint = query.cursor ? decodeCursor(query.cursor) : undefined;
    const excludedOwnerIds = viewerUserId
      ? await this.external.getBlockedPeerIds(viewerUserId)
      : undefined;

    const rawDocs = await this.repo.listActive({
      city: query.city,
      area: query.area,
      listingType: query.listingType,
      posterRole: query.posterRole,
      minRentMinor: query.minRentMinor,
      maxRentMinor: query.maxRentMinor,
      availableBy: query.availableBy,
      occupancy: query.occupancy,
      amenity: query.amenity,
      lat: query.lat,
      lng: query.lng,
      radiusKm: query.radiusKm,
      excludedOwnerIds,
      cursor: cursorPoint,
      limit: query.limit,
    });

    const hasMore = rawDocs.length > query.limit;
    const pageDocs = hasMore ? rawDocs.slice(0, query.limit) : rawDocs;
    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor = hasMore && lastDoc ? encodeCursor(lastDoc.createdAt, lastDoc._id) : null;

    const ownerIds = [...new Set(pageDocs.map((d) => d.ownerId.toString()))];
    const ownerNames = await this.external.findOwnerNamesByIds(ownerIds);

    // Public list never includes exactAddress even if viewer owns one of the listings
    const items = pageDocs.map((doc) =>
      toAccommodationDto(doc, ownerNames.get(doc.ownerId.toString()) ?? null, false),
    );

    return {
      items,
      page: { nextCursor, hasMore },
    };
  }

  async getListingById(
    listingId: string,
    viewer?: { userId: string; role: UserRole },
  ): Promise<AccommodationListingDto> {
    const doc = await this.repo.findById(listingId);
    if (!doc) {
      throw new NotFoundError("Accommodation listing not found");
    }

    const isOwner = viewer?.userId === doc.ownerId.toString();
    const isAdmin = viewer?.role === "admin";
    if ((doc.moderationStatus !== "visible" || doc.status === "removed") && !isOwner && !isAdmin) {
      throw new NotFoundError("Accommodation listing not found");
    }

    if (viewer && !isOwner) {
      const blocked = await this.external.isBlockedEitherWay(viewer.userId, doc.ownerId.toString());
      if (blocked) {
        throw new NotFoundError("Accommodation listing not found");
      }
    }

    const names = await this.external.findOwnerNamesByIds([doc.ownerId.toString()]);
    return toAccommodationDto(doc, names.get(doc.ownerId.toString()) ?? null, isOwner || isAdmin);
  }

  async updateListing(
    listingId: string,
    actorId: string,
    input: UpdateAccommodationInput,
  ): Promise<AccommodationListingDto> {
    const existing = await this.repo.findById(listingId);
    if (!existing || existing.status === "removed") {
      throw new NotFoundError("Accommodation listing not found");
    }
    if (existing.ownerId.toString() !== actorId) {
      throw new ForbiddenError("You can only edit your own accommodation listings");
    }

    const updated = await this.repo.updateById(listingId, input);
    if (!updated) {
      throw new NotFoundError("Accommodation listing not found");
    }

    const names = await this.external.findOwnerNamesByIds([actorId]);
    return toAccommodationDto(updated, names.get(actorId) ?? null, true);
  }

  async createEnquiry(
    listingId: string,
    enquirerId: string,
    input: CreateAccommodationEnquiryInput,
  ): Promise<{
    id: string;
    listingId: string;
    ownerId: string;
    moveInDate: string | null;
    createdAt: string;
  }> {
    const listing = await this.repo.findById(listingId);
    if (!listing || listing.status !== "active" || listing.moderationStatus !== "visible") {
      throw new NotFoundError("Active accommodation listing not found");
    }
    if (listing.ownerId.toString() === enquirerId) {
      throw new ValidationError("Cannot enquire on your own accommodation listing");
    }

    const blocked = await this.external.isBlockedEitherWay(enquirerId, listing.ownerId.toString());
    if (blocked) {
      throw new ForbiddenError("Cannot interact with a blocked user");
    }

    const enquiry = await this.repo.createEnquiry({
      listingId,
      enquirerId,
      ownerId: listing.ownerId.toString(),
      moveInDate: input.moveInDate,
      message: input.message,
    });

    return {
      id: enquiry._id.toString(),
      listingId: enquiry.listingId.toString(),
      ownerId: enquiry.ownerId.toString(),
      moveInDate: enquiry.moveInDate ? enquiry.moveInDate.toISOString() : null,
      createdAt: enquiry.createdAt.toISOString(),
    };
  }

  async existsById(listingId: string): Promise<boolean> {
    return this.repo.existsById(listingId);
  }
}
