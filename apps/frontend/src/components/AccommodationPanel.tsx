import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  apiClient,
  type AccommodationListing,
  type AccommodationListingType,
  type AccommodationPosterRole,
} from "../api/client";

interface AccommodationPanelProps {
  accessToken?: string;
  currentUserId?: string;
  onNotify: (feedback: { kind: "success" | "error"; text: string }) => void;
}

export function AccommodationPanel({
  accessToken,
  currentUserId,
  onNotify,
}: AccommodationPanelProps) {
  const [items, setItems] = useState<AccommodationListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterCity, setFilterCity] = useState("");
  const [filterType, setFilterType] = useState<AccommodationListingType | "">("");
  const [maxRentMajor, setMaxRentMajor] = useState("");
  const [filterLat, setFilterLat] = useState("");
  const [filterLng, setFilterLng] = useState("");
  const [filterRadiusKm, setFilterRadiusKm] = useState("10");

  // Create form
  const [posterRole, setPosterRole] = useState<AccommodationPosterRole>("owner");
  const [listingType, setListingType] = useState<AccommodationListingType>("room");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [rentMajor, setRentMajor] = useState("12000");
  const [depositMajor, setDepositMajor] = useState("24000");
  const [city, setCity] = useState("");
  const [area, setArea] = useState("");
  const [exactAddress, setExactAddress] = useState("");
  const [availableFrom, setAvailableFrom] = useState("2027-01-01");
  const [occupancy, setOccupancy] = useState("1");
  const [amenitiesText, setAmenitiesText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Edit own accommodation state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editStatus, setEditStatus] = useState<"active" | "paused" | "rented">("active");

  const loadListings = useCallback(async () => {
    setLoading(true);
    try {
      const maxRentMinor = maxRentMajor.trim() ? Math.round(Number(maxRentMajor) * 100) : undefined;
      const latNum = filterLat.trim() ? Number(filterLat) : undefined;
      const lngNum = filterLng.trim() ? Number(filterLng) : undefined;
      const radiusNum = filterRadiusKm.trim() ? Number(filterRadiusKm) : undefined;
      const hasGeo =
        latNum !== undefined &&
        lngNum !== undefined &&
        Number.isFinite(latNum) &&
        Number.isFinite(lngNum);
      const res = await apiClient.listAccommodation(
        {
          city: filterCity.trim() || undefined,
          listingType: filterType || undefined,
          maxRentMinor:
            maxRentMinor !== undefined && Number.isFinite(maxRentMinor) ? maxRentMinor : undefined,
          lat: hasGeo ? latNum : undefined,
          lng: hasGeo ? lngNum : undefined,
          radiusKm:
            hasGeo && radiusNum !== undefined && Number.isFinite(radiusNum) ? radiusNum : undefined,
          limit: 12,
        },
        accessToken,
      );
      setItems(res.data);
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load accommodation listings",
      });
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    filterCity,
    filterLat,
    filterLng,
    filterRadiusKm,
    filterType,
    maxRentMajor,
    onNotify,
  ]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setSubmitting(true);
    try {
      const amenities = amenitiesText
        .split(",")
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean);
      await apiClient.createAccommodation(accessToken, {
        posterRole,
        listingType,
        title,
        description,
        rentMinor: Math.round(Number(rentMajor) * 100),
        depositMinor: Math.round(Number(depositMajor) * 100),
        city,
        area,
        exactAddress: exactAddress.trim() || undefined,
        availableFrom,
        occupancy: Number(occupancy) || 1,
        amenities,
      });
      setTitle("");
      setDescription("");
      setCity("");
      setArea("");
      setExactAddress("");
      setAmenitiesText("");
      onNotify({ kind: "success", text: "Accommodation listing published." });
      await loadListings();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to publish accommodation listing",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEnquire(listingId: string) {
    if (!accessToken) return;
    try {
      await apiClient.sendAccommodationEnquiry(
        accessToken,
        listingId,
        "Hello! I would like to schedule a visit and learn more about this place.",
      );
      onNotify({ kind: "success", text: "Accommodation enquiry sent." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not send enquiry",
      });
    }
  }

  async function handleReport(listingId: string) {
    if (!accessToken) return;
    try {
      await apiClient.reportContent(accessToken, {
        targetType: "accommodation",
        targetId: listingId,
        reason: "Suspicious accommodation listing",
      });
      onNotify({ kind: "success", text: "Listing reported for review." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not submit report",
      });
    }
  }

  function startEdit(item: AccommodationListing) {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditStatus(item.status === "paused" || item.status === "rented" ? item.status : "active");
  }

  async function handleSaveEdit(e: FormEvent, listingId: string) {
    e.preventDefault();
    if (!accessToken) return;
    try {
      await apiClient.updateAccommodation(accessToken, listingId, {
        title: editTitle,
        status: editStatus,
      });
      setEditingId(null);
      onNotify({ kind: "success", text: "Accommodation listing updated." });
      await loadListings();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update accommodation listing",
      });
    }
  }

  return (
    <section className="card" aria-labelledby="accommodation-heading">
      <div className="section-header">
        <div>
          <h2 id="accommodation-heading">Accommodation &amp; Roommates</h2>
          <p className="muted">
            Verified room and roommate discovery with private street addresses concealed publicly.
          </p>
        </div>
      </div>

      <div className="filters">
        <label>
          City
          <input
            type="text"
            value={filterCity}
            onChange={(e) => setFilterCity(e.target.value)}
            placeholder="delhi"
          />
        </label>
        <label>
          Listing Type
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as AccommodationListingType | "")}
          >
            <option value="">All types</option>
            <option value="room">room</option>
            <option value="shared_room">shared_room</option>
            <option value="looking_for_roommate">looking_for_roommate</option>
          </select>
        </label>
        <label>
          Max Rent (INR)
          <input
            type="number"
            min={0}
            value={maxRentMajor}
            onChange={(e) => setMaxRentMajor(e.target.value)}
            placeholder="15000"
          />
        </label>
        <label>
          Latitude (optional)
          <input
            type="number"
            step="any"
            value={filterLat}
            onChange={(e) => setFilterLat(e.target.value)}
            placeholder="12.9352"
          />
        </label>
        <label>
          Longitude (optional)
          <input
            type="number"
            step="any"
            value={filterLng}
            onChange={(e) => setFilterLng(e.target.value)}
            placeholder="77.6245"
          />
        </label>
        <label>
          Radius (km)
          <input
            type="number"
            min={1}
            max={100}
            value={filterRadiusKm}
            onChange={(e) => setFilterRadiusKm(e.target.value)}
          />
        </label>
      </div>

      {accessToken && (
        <form className="form post-composer" onSubmit={handleCreate}>
          <h3>Post Accommodation / Roommate Listing</h3>
          <div className="row">
            <label>
              Poster Role
              <select
                value={posterRole}
                onChange={(e) => setPosterRole(e.target.value as AccommodationPosterRole)}
              >
                <option value="owner">owner</option>
                <option value="broker">broker</option>
                <option value="roommate_seeker">roommate_seeker</option>
              </select>
            </label>
            <label>
              Listing Type
              <select
                value={listingType}
                onChange={(e) => setListingType(e.target.value as AccommodationListingType)}
              >
                <option value="room">room</option>
                <option value="shared_room">shared_room</option>
                <option value="looking_for_roommate">looking_for_roommate</option>
              </select>
            </label>
            <label>
              Occupancy
              <input
                type="number"
                min={1}
                max={10}
                value={occupancy}
                onChange={(e) => setOccupancy(e.target.value)}
              />
            </label>
          </div>
          <label>
            Title
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Furnished 1BHK Room near Hauz Khas"
            />
          </label>
          <div className="row">
            <label>
              Monthly Rent (INR)
              <input
                type="number"
                required
                min={0}
                value={rentMajor}
                onChange={(e) => setRentMajor(e.target.value)}
              />
            </label>
            <label>
              Deposit (INR)
              <input
                type="number"
                min={0}
                value={depositMajor}
                onChange={(e) => setDepositMajor(e.target.value)}
              />
            </label>
            <label>
              Available From
              <input
                type="date"
                required
                value={availableFrom}
                onChange={(e) => setAvailableFrom(e.target.value)}
              />
            </label>
          </div>
          <div className="row">
            <label>
              City
              <input
                type="text"
                required
                minLength={2}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="New Delhi"
              />
            </label>
            <label>
              Public Locality / Area
              <input
                type="text"
                required
                minLength={2}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="Hauz Khas"
              />
            </label>
            <label>
              Exact Address (kept private)
              <input
                type="text"
                value={exactAddress}
                onChange={(e) => setExactAddress(e.target.value)}
                placeholder="Flat 4B, Street 2 (hidden publicly)"
              />
            </label>
          </div>
          <label>
            Amenities (comma-separated)
            <input
              type="text"
              value={amenitiesText}
              onChange={(e) => setAmenitiesText(e.target.value)}
              placeholder="wifi, ac, laundry"
            />
          </label>
          <label>
            Description
            <textarea
              rows={2}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Room rules, metro proximity, roommate preferences..."
            />
          </label>
          <button type="submit" disabled={submitting}>
            {submitting ? "Publishing..." : "Publish Accommodation"}
          </button>
        </form>
      )}

      <div className="post-list">
        {loading && items.length === 0 ? (
          <p className="muted">Loading accommodation listings...</p>
        ) : items.length === 0 ? (
          <p className="muted">No active accommodation listings match your filters.</p>
        ) : (
          items.map((item) => (
            <article key={item.id} className="post-item">
              <div className="post-meta">
                <span className="pill">{item.listingType}</span>
                <span className="pill">{item.posterRole}</span>
                <strong>
                  {item.currency} {(item.rentMinor / 100).toFixed(0)}/mo
                </strong>
                <span className="muted">
                  {item.area}, {item.city} · Available {item.availableFrom.slice(0, 10)}
                </span>
              </div>
              <h3>{item.title}</h3>
              <p className="post-body">{item.description}</p>
              {editingId === item.id && (
                <form className="form" onSubmit={(e) => void handleSaveEdit(e, item.id)}>
                  <div className="row">
                    <label>
                      Edit Title
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                    </label>
                    <label>
                      Listing Status
                      <select
                        value={editStatus}
                        onChange={(e) =>
                          setEditStatus(e.target.value as "active" | "paused" | "rented")
                        }
                      >
                        <option value="active">active</option>
                        <option value="paused">paused</option>
                        <option value="rented">rented</option>
                      </select>
                    </label>
                  </div>
                  <div className="post-actions">
                    <button type="submit">Save Listing</button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              {item.amenities.length > 0 && (
                <div className="tags">
                  {item.amenities.map((a) => (
                    <span key={a} className="tag">
                      {a}
                    </span>
                  ))}
                </div>
              )}
              {accessToken && item.ownerId === currentUserId && (
                <div className="post-actions">
                  <button type="button" className="btn-secondary" onClick={() => startEdit(item)}>
                    Edit Listing
                  </button>
                </div>
              )}
              {accessToken && item.ownerId !== currentUserId && (
                <div className="post-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleEnquire(item.id)}
                  >
                    Enquire
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleReport(item.id)}
                  >
                    Report
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
