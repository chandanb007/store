import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Pencil, Plus, Power, RefreshCw, TicketPercent, Trash2 } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import Filters from "../../common/Filters.jsx";
import Pagination from "../../common/Pagination.jsx";
import * as couponService from "../../../services/admin/couponService.js";
import { formatDate, formatMoney } from "../customer/format.js";
import { CouponEditor } from "./CouponEditor.jsx";
import { TYPES, describeDiscount } from "./couponForm.js";

const PAGE_SIZE = 10;
const EMPTY_FILTERS = { search: "", state: "", type: "" };
const STATES = {
  active: { label: "Active", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  scheduled: { label: "Scheduled", className: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  expired: { label: "Expired", className: "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300" },
  usedup: { label: "Used up", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300" },
  disabled: { label: "Switched off", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
};
const filterConfig = [
  { name: "search", label: "Search", type: "text", placeholder: "Code, name or description...", width: "lg" },
  {
    name: "state",
    label: "Status",
    type: "select",
    allLabel: "Any status",
    options: Object.entries(STATES).map(([value, { label }]) => ({ value, label })),
    width: "sm",
  },
  { name: "type", label: "Discount", type: "select", allLabel: "Any discount", options: TYPES, width: "sm" },
];
const iconButton =
  "p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";

export const Coupons = () => {
  const { addNotification } = useApp();
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [editing, setEditing] = useState(null); // null, "new" or a coupon id
  const [deleting, setDeleting] = useState(null);
  const latest = useRef(0);

  const load = async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const response = await couponService.getCoupons({ ...applied, page, pageSize: PAGE_SIZE });
      if (request !== latest.current) return;
      setData(response.data.data);
      setError("");
      // The last coupon on a page may just have left this filter.
      setPage((p) => Math.min(p, response.data.data.pagination.totalPages));
    } catch (err) {
      if (request === latest.current) setError(err.response?.data?.message || "Unable to load coupons.");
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

  const closeEditor = useCallback(() => setEditing(null), []);
  const handleSaved = (text) => {
    addNotification("success", text);
    setEditing(null);
    load();
  };

  const act = async (coupon, action, done) => {
    setBusyId(coupon.id);
    try {
      await action();
      addNotification("success", done);
      await load();
    } catch (err) {
      addNotification("error", err.response?.data?.message || "The coupon couldn't be changed.");
    }
    setBusyId(null);
  };
  const toggle = (coupon) =>
    act(
      coupon,
      () => couponService.setCouponStatus(coupon.id, !coupon.isEnabled),
      `${coupon.code} switched ${coupon.isEnabled ? "off" : "on"}.`,
    );
  const remove = async () => {
    await act(deleting, () => couponService.deleteCoupon(deleting.id), `${deleting.code} deleted.`);
    setDeleting(null);
  };
  const copy = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      addNotification("success", `${code} copied.`);
    } catch {
      addNotification("error", "The code couldn't be copied.");
    }
  };

  const coupons = data?.coupons ?? [];
  const summary = data?.summary;
  const filtered = Object.values(applied).some(Boolean);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <TicketPercent className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Coupons
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {summary
              ? `${summary.active} of ${summary.total} working now. ${summary.scheduled} scheduled, ${summary.expired} expired, ${summary.usedup} used up, ${summary.disabled} switched off.`
              : "Discount codes shoppers can use in their cart."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} title="Refresh" aria-label="Refresh" className="p-2 rounded-full border border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-gold-700 cursor-pointer">
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button type="button" onClick={() => setEditing("new")} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold-500 hover:bg-gold-600 text-stone-950 text-sm font-semibold cursor-pointer">
            <Plus className="w-4 h-4" /> New coupon
          </button>
        </div>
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
        {coupons.length === 0 && (
          <li className="px-4 py-10 text-center text-sm text-stone-500 dark:text-stone-400">
            {loading ? "Loading coupons..." : filtered ? "No coupons match these filters." : "No coupons yet. Create one to offer shoppers a discount."}
          </li>
        )}
        {coupons.map((coupon) => {
          const state = STATES[coupon.state];
          return (
            <li key={coupon.id} className="p-4 flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-6 text-sm text-stone-700 dark:text-stone-300">
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-stone-900 dark:text-stone-100 break-all">{coupon.code}</span>
                  <button type="button" onClick={() => copy(coupon.code)} title="Copy code" aria-label={`Copy ${coupon.code}`} className="text-stone-500 dark:text-stone-400 hover:text-gold-700 cursor-pointer">
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${state.className}`}>{state.label}</span>
                </div>
                <p>
                  <span className="font-semibold text-stone-900 dark:text-stone-100">{describeDiscount(coupon)}</span>
                  {coupon.minimumAmount ? ` on orders from ${formatMoney(coupon.minimumAmount)}` : ""}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400 break-words">
                  {coupon.name}. {formatDate(coupon.startDate)} to {formatDate(coupon.endDate)}.{" "}
                  {coupon.customerCount ? `Only ${coupon.customerCount} chosen ${coupon.customerCount === 1 ? "customer" : "customers"}` : "Everyone"}.
                </p>
              </div>
              <div className="lg:w-56 shrink-0 space-y-0.5">
                <p>
                  Used <strong className="text-stone-900 dark:text-stone-100">{coupon.usedCount}</strong>
                  {coupon.usageLimit ? ` of ${coupon.usageLimit}` : ""} {coupon.usedCount === 1 && !coupon.usageLimit ? "time" : "times"}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {coupon.discountType === "FREE_SHIPPING" ? "" : `${formatMoney(coupon.discountGiven)} discount, `}{formatMoney(coupon.sales)} sales
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button type="button" onClick={() => setEditing(coupon.id)} title="Edit" aria-label={`Edit ${coupon.code}`} className={iconButton}>
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => toggle(coupon)}
                  disabled={busyId === coupon.id}
                  title={coupon.isEnabled ? "Switch off" : "Switch on"}
                  aria-label={`Switch ${coupon.isEnabled ? "off" : "on"} ${coupon.code}`}
                  className={iconButton}
                >
                  <Power className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(coupon)}
                  disabled={coupon.isUsed || busyId === coupon.id}
                  title={coupon.isUsed ? "Used coupons can't be deleted" : "Delete"}
                  aria-label={`Delete ${coupon.code}`}
                  className={iconButton}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <Pagination
        currentPage={data?.pagination.page ?? 1}
        totalPages={data?.pagination.totalPages ?? 1}
        onPageChange={setPage}
        totalItems={data?.pagination.totalRecords ?? 0}
        pageSize={PAGE_SIZE}
      />

      {editing && <CouponEditor couponId={editing === "new" ? null : editing} onClose={closeEditor} onSaved={handleSaved} />}

      {deleting && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-coupon-title" className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 p-6 shadow-xl">
            <h2 id="delete-coupon-title" className="font-serif text-lg font-bold text-stone-900 dark:text-white break-all">Delete {deleting.code}?</h2>
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">Nobody has used it yet. This can't be undone.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" autoFocus onClick={() => setDeleting(null)} disabled={busyId !== null} className="px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-sm font-semibold text-stone-700 dark:text-stone-200 cursor-pointer">
                Keep it
              </button>
              <button type="button" onClick={remove} disabled={busyId !== null} className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60">
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
