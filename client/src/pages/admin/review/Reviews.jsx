import { AdminLink } from "../../../components/AdminLink.jsx";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff, RefreshCw, Star } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import { Stars } from "../../../components/Stars.jsx";
import Filters from "../../common/Filters.jsx";
import Pagination from "../../common/Pagination.jsx";
import * as reviewService from "../../../services/admin/reviewService.js";
import { Avatar } from "../../../components/Avatar.jsx";
import { formatDate } from "../customer/format.js";

const PAGE_SIZE = 10;
const EMPTY_FILTERS = { search: "", rating: "", status: "" };
const filterConfig = [
  { name: "search", label: "Search", type: "text", placeholder: "Product, customer or review text...", width: "lg" },
  {
    name: "rating",
    label: "Rating",
    type: "select",
    allLabel: "Any rating",
    options: [5, 4, 3, 2, 1].map((n) => ({ label: `${n} star${n === 1 ? "" : "s"}`, value: String(n) })),
    width: "sm",
  },
  {
    name: "status",
    label: "Shown in store",
    type: "select",
    allLabel: "All reviews",
    options: [{ label: "Shown", value: "visible" }, { label: "Hidden", value: "hidden" }],
    width: "sm",
  },
];

export const Reviews = () => {
  const { addNotification } = useApp();
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const latest = useRef(0);

  const load = async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const response = await reviewService.getReviews({ ...applied, page, pageSize: PAGE_SIZE });
      if (request !== latest.current) return;
      setData(response.data.data);
      setError("");
      // The last review on a page may just have left this filter.
      setPage((p) => Math.min(p, response.data.data.pagination.totalPages));
    } catch (err) {
      if (request === latest.current) setError(err.response?.data?.message || "Unable to load reviews.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applied, page]);

  const applyFilters = (next) => {
    setFilters(next);
    setApplied({ ...next });
    setPage(1);
  };

  const toggle = async (review) => {
    setBusyId(review.id);
    try {
      await reviewService.setHidden(review.id, !review.isHidden);
      addNotification("success", review.isHidden ? "Review is shown in the store again." : "Review hidden from the store.");
      await load();
    } catch (err) {
      addNotification("error", err.response?.data?.message || "The review couldn't be updated.");
    }
    setBusyId(null);
  };

  const reviews = data?.reviews ?? [];
  const summary = data?.summary;
  const filtered = Object.values(applied).some(Boolean);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Star className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Product Reviews
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {summary
              ? `${summary.reviewCount} shown in the store${summary.rating ? `, ${summary.rating} stars on average` : ""}. ${summary.hidden} hidden.`
              : "From customers whose order was delivered."}
          </p>
        </div>
        <button type="button" onClick={load} title="Refresh" aria-label="Refresh" className="p-2 rounded-full border border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-gold-700 cursor-pointer">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <Filters
        filters={filterConfig}
        values={filters}
        onChange={(name, value) => setFilters((prev) => ({ ...prev, [name]: value }))}
        onApply={() => applyFilters(filters)}
        onClear={() => applyFilters(EMPTY_FILTERS)}
      />

      {error && <div role="alert" className="px-4 py-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}

      <ul className={`divide-y divide-stone-200 dark:divide-stone-800 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 ${loading ? "opacity-60" : ""}`}>
        {reviews.length === 0 && (
          <li className="px-4 py-10 text-center text-sm text-stone-500 dark:text-stone-400">
            {loading ? "Loading reviews..." : filtered ? "No reviews match these filters." : "No reviews yet. Customers can write one once their order is delivered."}
          </li>
        )}
        {reviews.map((review) => (
          <li key={review.id} className="p-4 flex flex-col sm:flex-row sm:items-start gap-4">
            <Avatar photo={review.customer.photo} className="w-10 h-10" />
            <div className="flex-1 min-w-0 space-y-1.5 text-sm text-stone-700 dark:text-stone-300">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Stars rating={review.rating} />
                <Link to={`/product/${review.product.id}#reviews`} className="font-semibold text-stone-900 dark:text-stone-100 hover:underline capitalize">{review.product.title}</Link>
                {review.isHidden && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300">Hidden</span>}
              </div>
              <p className="whitespace-pre-line break-words">{review.comment || <span className="text-stone-500 dark:text-stone-400">No written review</span>}</p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                <AdminLink to={`/admin/customers?customer=${review.customer.id}`} className="font-semibold hover:underline capitalize">{review.customer.name}</AdminLink> ({review.customer.email}), {formatDate(review.createdAt)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggle(review)}
              disabled={busyId === review.id}
              className="self-start shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 cursor-pointer disabled:opacity-60"
            >
              {review.isHidden ? <><Eye className="w-3.5 h-3.5" /> Show</> : <><EyeOff className="w-3.5 h-3.5" /> Hide</>}
            </button>
          </li>
        ))}
      </ul>

      <Pagination
        currentPage={data?.pagination.page ?? 1}
        totalPages={data?.pagination.totalPages ?? 1}
        onPageChange={setPage}
        totalItems={data?.pagination.totalRecords ?? 0}
        pageSize={PAGE_SIZE}
      />
    </div>
  );
};
