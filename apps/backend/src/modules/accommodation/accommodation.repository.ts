import { Types, type FilterQuery } from "mongoose";
import type { CursorPoint } from "../../shared/cursor.js";
import {
  AccommodationEnquiryModel,
  AccommodationListingModel,
  type AccommodationEnquiryDoc,
  type AccommodationListingDoc,
  type AccommodationListingType,
  type AccommodationPosterRole,
} from "./accommodation.models.js";
import type {
  CreateAccommodationInput,
  UpdateAccommodationInput,
} from "./accommodation.schemas.js";

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface ListAccommodationFilter {
  city?: string;
  area?: string;
  listingType?: AccommodationListingType;
  posterRole?: AccommodationPosterRole;
  minRentMinor?: number;
  maxRentMinor?: number;
  availableBy?: Date;
  occupancy?: number;
  amenity?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  excludedOwnerIds?: string[];
  cursor?: CursorPoint;
  limit: number;
}

/**
 * Persistence repository for accommodation listings and enquiries.
 */
export class AccommodationRepository {
  async create(ownerId: string, input: CreateAccommodationInput): Promise<AccommodationListingDoc> {
    return AccommodationListingModel.create({
      ownerId: new Types.ObjectId(ownerId),
      posterRole: input.posterRole,
      listingType: input.listingType,
      title: input.title,
      description: input.description,
      rentMinor: input.rentMinor,
      depositMinor: input.depositMinor,
      currency: input.currency,
      city: input.city,
      area: input.area,
      exactAddress: input.exactAddress ?? "",
      geo: input.geo
        ? { type: "Point", coordinates: [input.geo.longitude, input.geo.latitude] }
        : undefined,
      availableFrom: input.availableFrom,
      occupancy: input.occupancy,
      amenities: input.amenities ?? [],
      imageKeys: input.imageKeys ?? [],
    });
  }

  async findById(id: string): Promise<AccommodationListingDoc | null> {
    if (!Types.ObjectId.isValid(id)) {
      return null;
    }
    return AccommodationListingModel.findById(id).exec();
  }

  async existsById(id: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) {
      return false;
    }
    const hit = await AccommodationListingModel.exists({ _id: new Types.ObjectId(id) });
    return hit !== null;
  }

  async setModerationStatus(
    id: string,
    moderationStatus: "visible" | "hidden" | "removed",
  ): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      return;
    }
    await AccommodationListingModel.findByIdAndUpdate(id, { $set: { moderationStatus } }).exec();
  }

  async updateById(
    id: string,
    input: UpdateAccommodationInput,
  ): Promise<AccommodationListingDoc | null> {
    const updateSet: Record<string, unknown> = {};
    if (input.posterRole !== undefined) updateSet.posterRole = input.posterRole;
    if (input.listingType !== undefined) updateSet.listingType = input.listingType;
    if (input.title !== undefined) updateSet.title = input.title;
    if (input.description !== undefined) updateSet.description = input.description;
    if (input.rentMinor !== undefined) updateSet.rentMinor = input.rentMinor;
    if (input.depositMinor !== undefined) updateSet.depositMinor = input.depositMinor;
    if (input.city !== undefined) updateSet.city = input.city;
    if (input.area !== undefined) updateSet.area = input.area;
    if (input.exactAddress !== undefined) updateSet.exactAddress = input.exactAddress;
    if (input.availableFrom !== undefined) updateSet.availableFrom = input.availableFrom;
    if (input.occupancy !== undefined) updateSet.occupancy = input.occupancy;
    if (input.amenities !== undefined) updateSet.amenities = input.amenities;
    if (input.imageKeys !== undefined) updateSet.imageKeys = input.imageKeys;
    if (input.status !== undefined) updateSet.status = input.status;

    return AccommodationListingModel.findByIdAndUpdate(
      id,
      { $set: updateSet },
      { new: true, runValidators: true },
    ).exec();
  }

  async listActive(filter: ListAccommodationFilter): Promise<AccommodationListingDoc[]> {
    const query: FilterQuery<AccommodationListingDoc> = {
      status: "active",
      moderationStatus: "visible",
    };

    if (filter.city) {
      query.city = filter.city;
    }
    if (filter.area) {
      query.area = new RegExp(escapeRegex(filter.area), "i");
    }
    if (filter.listingType) {
      query.listingType = filter.listingType;
    }
    if (filter.posterRole) {
      query.posterRole = filter.posterRole;
    }
    if (filter.minRentMinor !== undefined || filter.maxRentMinor !== undefined) {
      const rentQuery: Record<string, number> = {};
      if (filter.minRentMinor !== undefined) rentQuery.$gte = filter.minRentMinor;
      if (filter.maxRentMinor !== undefined) rentQuery.$lte = filter.maxRentMinor;
      query.rentMinor = rentQuery;
    }
    if (filter.availableBy) {
      query.availableFrom = { $lte: filter.availableBy };
    }
    if (filter.occupancy !== undefined) {
      query.occupancy = { $gte: filter.occupancy };
    }
    if (filter.amenity) {
      query.amenities = filter.amenity;
    }
    if (filter.lat !== undefined && filter.lng !== undefined) {
      const radiusKm = filter.radiusKm ?? 10;
      const earthRadiusKm = 6378.1;
      query.geo = {
        $geoWithin: {
          $centerSphere: [[filter.lng, filter.lat], radiusKm / earthRadiusKm],
        },
      };
    }
    if (filter.excludedOwnerIds && filter.excludedOwnerIds.length > 0) {
      const excludedObjIds = filter.excludedOwnerIds
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));
      if (excludedObjIds.length > 0) {
        query.ownerId = { $nin: excludedObjIds };
      }
    }
    if (filter.cursor) {
      query.$or = [
        { createdAt: { $lt: filter.cursor.createdAt } },
        { createdAt: filter.cursor.createdAt, _id: { $lt: filter.cursor.id } },
      ];
    }

    return AccommodationListingModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(filter.limit + 1)
      .exec();
  }

  async createEnquiry(input: {
    listingId: string;
    enquirerId: string;
    ownerId: string;
    moveInDate?: Date;
    message: string;
  }): Promise<AccommodationEnquiryDoc> {
    return AccommodationEnquiryModel.create({
      listingId: new Types.ObjectId(input.listingId),
      enquirerId: new Types.ObjectId(input.enquirerId),
      ownerId: new Types.ObjectId(input.ownerId),
      moveInDate: input.moveInDate ?? null,
      message: input.message,
    });
  }
}
