import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  apiClient,
  type ListingCategory,
  type ListingCondition,
  type MarketplaceListing,
  type MarketplaceOrder,
} from "../api/client";

interface MarketplacePanelProps {
  accessToken?: string;
  currentUserId?: string;
  onNotify: (feedback: { kind: "success" | "error"; text: string }) => void;
}

const CATEGORIES: ListingCategory[] = [
  "books",
  "electronics",
  "furniture",
  "cycles",
  "notes",
  "essentials",
  "other",
];

function formatPrice(priceMinor: number, currency: "INR" | "USD"): string {
  const major = (priceMinor / 100).toFixed(2);
  return `${currency} ${major}`;
}

export function MarketplacePanel({ accessToken, currentUserId, onNotify }: MarketplacePanelProps) {
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterCategory, setFilterCategory] = useState<ListingCategory | "">("");
  const [filterCity, setFilterCity] = useState("");
  const [searchQ, setSearchQ] = useState("");

  // Create listing form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ListingCategory>("books");
  const [condition, setCondition] = useState<ListingCondition>("good");
  const [priceMajor, setPriceMajor] = useState("250");
  const [city, setCity] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Edit own listing & order history
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPriceMajor, setEditPriceMajor] = useState("");
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [orderRole, setOrderRole] = useState<"buyer" | "seller">("buyer");

  const loadListings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.listListings(
        {
          category: filterCategory || undefined,
          city: filterCity.trim() || undefined,
          q: searchQ.trim() || undefined,
          limit: 12,
        },
        accessToken,
      );
      setListings(res.data);
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load marketplace listings",
      });
    } finally {
      setLoading(false);
    }
  }, [accessToken, filterCategory, filterCity, onNotify, searchQ]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  const loadOrders = useCallback(async () => {
    if (!accessToken) {
      setOrders([]);
      return;
    }
    try {
      const res = await apiClient.listOrders(accessToken, orderRole);
      setOrders(res.data);
    } catch {
      // Optional order history gracefully ignored if unavailable
    }
  }, [accessToken, orderRole]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  async function handleCreateListing(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setSubmitting(true);
    try {
      const priceMinor = Math.round(Number(priceMajor) * 100);
      await apiClient.createListing(accessToken, {
        title,
        description,
        category,
        condition,
        priceMinor: Number.isFinite(priceMinor) && priceMinor >= 0 ? priceMinor : 0,
        currency: "INR",
        location: { city },
      });
      setTitle("");
      setDescription("");
      setCity("");
      onNotify({ kind: "success", text: "Marketplace listing published." });
      await loadListings();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to publish listing",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEnquire(listingId: string) {
    if (!accessToken) return;
    try {
      await apiClient.sendListingEnquiry(
        accessToken,
        listingId,
        "Hi! Is this item still available for campus pickup?",
      );
      onNotify({ kind: "success", text: "Enquiry sent to seller." });
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not send enquiry",
      });
    }
  }

  async function handleOrder(listingId: string) {
    if (!accessToken) return;
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? `ord-${crypto.randomUUID()}`
          : `ord-${Date.now()}-${Math.random()}`;
      const res = await apiClient.createOrder(accessToken, listingId, idempotencyKey);
      onNotify({
        kind: "success",
        text: `Order ${res.data.order.id} created (${res.data.order.status}).`,
      });
      await Promise.all([loadListings(), loadOrders()]);
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not place order",
      });
    }
  }

  function startEditingListing(item: MarketplaceListing) {
    setEditingListingId(item.id);
    setEditTitle(item.title);
    setEditPriceMajor(String(item.priceMinor / 100));
  }

  async function handleSaveListingEdit(e: FormEvent, listingId: string) {
    e.preventDefault();
    if (!accessToken) return;
    try {
      const priceMinor = Math.round(Number(editPriceMajor) * 100);
      await apiClient.updateListing(accessToken, listingId, {
        title: editTitle,
        priceMinor: Number.isFinite(priceMinor) && priceMinor >= 0 ? priceMinor : undefined,
      });
      setEditingListingId(null);
      onNotify({ kind: "success", text: "Listing updated." });
      await loadListings();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update listing",
      });
    }
  }

  async function handleArchiveListing(listingId: string) {
    if (!accessToken) return;
    try {
      await apiClient.archiveListing(accessToken, listingId);
      onNotify({ kind: "success", text: "Listing archived." });
      await loadListings();
    } catch (err) {
      onNotify({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not archive listing",
      });
    }
  }

  return (
    <section className="card" aria-labelledby="marketplace-heading">
      <div className="section-header">
        <div>
          <h2 id="marketplace-heading">Student Marketplace</h2>
          <p className="muted">Buy and sell books, cycles, electronics, and campus essentials.</p>
        </div>
      </div>

      <div className="filters">
        <label>
          Category
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value as ListingCategory | "")}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          City
          <input
            type="text"
            value={filterCity}
            onChange={(e) => setFilterCity(e.target.value)}
            placeholder="New Delhi"
          />
        </label>
        <label>
          Search
          <input
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search listings..."
          />
        </label>
      </div>

      {accessToken && (
        <form className="form post-composer" onSubmit={handleCreateListing}>
          <h3>List an Item</h3>
          <div className="row">
            <label>
              Title
              <input
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Engineering Mathematics Textbook"
              />
            </label>
            <label>
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ListingCategory)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Condition
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as ListingCondition)}
              >
                <option value="new">new</option>
                <option value="like_new">like_new</option>
                <option value="good">good</option>
                <option value="fair">fair</option>
              </select>
            </label>
          </div>
          <div className="row">
            <label>
              Price (INR)
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={priceMajor}
                onChange={(e) => setPriceMajor(e.target.value)}
              />
            </label>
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
          </div>
          <label>
            Description
            <textarea
              rows={2}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Condition details, edition, pickup area..."
            />
          </label>
          <button type="submit" disabled={submitting}>
            {submitting ? "Publishing..." : "Publish Listing"}
          </button>
        </form>
      )}

      <div className="post-list">
        {loading && listings.length === 0 ? (
          <p className="muted">Loading marketplace listings...</p>
        ) : listings.length === 0 ? (
          <p className="muted">No active listings match your filters.</p>
        ) : (
          listings.map((item) => (
            <article key={item.id} className="post-item">
              <div className="post-meta">
                <span className="pill">{item.category}</span>
                <strong>{formatPrice(item.priceMinor, item.currency)}</strong>
                <span className="muted">
                  {item.condition} · {item.location.city} · by {item.sellerDisplayName ?? "Seller"}
                </span>
              </div>
              <h3>{item.title}</h3>
              <p className="post-body">{item.description}</p>
              {editingListingId === item.id && (
                <form className="form" onSubmit={(e) => void handleSaveListingEdit(e, item.id)}>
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
                      Edit Price ({item.currency})
                      <input
                        type="number"
                        required
                        min={0}
                        step="0.01"
                        value={editPriceMajor}
                        onChange={(e) => setEditPriceMajor(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="post-actions">
                    <button type="submit">Save Listing</button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setEditingListingId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              {accessToken && item.sellerId === currentUserId && (
                <div className="post-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => startEditingListing(item)}
                  >
                    Edit Listing
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleArchiveListing(item.id)}
                  >
                    Archive
                  </button>
                </div>
              )}
              {accessToken && item.sellerId !== currentUserId && (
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
                    onClick={() => void handleOrder(item.id)}
                  >
                    Reserve &amp; Order
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </div>

      {accessToken && (
        <div className="sub-card">
          <div className="section-header">
            <h3>Order History ({orders.length})</h3>
            <div className="post-actions">
              <button
                type="button"
                className={orderRole === "buyer" ? "tab tab-active" : "tab"}
                onClick={() => setOrderRole("buyer")}
              >
                Buyer Orders
              </button>
              <button
                type="button"
                className={orderRole === "seller" ? "tab tab-active" : "tab"}
                onClick={() => setOrderRole("seller")}
              >
                Seller Orders
              </button>
            </div>
          </div>
          {orders.length === 0 ? (
            <p className="muted">No orders for this role yet.</p>
          ) : (
            <div className="post-list">
              {orders.map((ord) => (
                <div key={ord.id} className="post-item">
                  <div className="post-meta">
                    <span className="pill">{ord.status}</span>
                    <strong>{formatPrice(ord.amountMinor, ord.currency)}</strong>
                    <span className="muted">Order {ord.id}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
