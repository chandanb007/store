import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Undo2 } from "lucide-react";
import Pagination from "../../common/Pagination.jsx";
import * as returnService from "../../../services/returnService.js";
import { inputClass, panelClass, secondaryButton } from "../notifications/styles.js";
import { ReturnCard } from "./ReturnCard.jsx";

const PAGE_SIZE = 10;
const TABS = [["open", "All open"], ["new", "To answer"], ["waiting", "Waiting for the parcel"], ["torefund", "To refund"], ["closed", "Closed"]];

/** Customers' return requests: answer them, take the items back, record the refund. */
export const Returns = () => {
  const [tab, setTab] = useState("open");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = (latest.current += 1);
    setLoading(true);
    try {
      const { data: reply } = await returnService.getReturns({ tab, search, page, pageSize: PAGE_SIZE });
      if (mine !== latest.current) return;
      setData(reply.data);
      setError("");
      setPage((p) => Math.min(p, reply.data.pagination.totalPages));
    } catch (err) {
      if (mine === latest.current) setError(err.response?.data?.message || "The returns couldn't be loaded. Please try again.");
    }
    if (mine === latest.current) setLoading(false);
  }, [tab, search, page]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-4xl space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><Undo2 className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Returns</h1>
          <p>Customers ask from their orders page, within the days in your refund policy.</p>
        </div>
        <button type="button" onClick={load} aria-label="Refresh" title="Refresh" className={secondaryButton}><RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /></button>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Which returns">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setPage(1); }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ${tab === key ? "bg-stone-900 border-stone-900 text-white dark:bg-stone-100 dark:border-stone-100 dark:text-stone-900" : "border-stone-300 dark:border-stone-700"}`}>
            {label} {data && <span className="opacity-70">{data.counts[key]}</span>}
          </button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(text.trim()); }} className="flex gap-2">
        <input type="search" aria-label="Search returns" value={text} onChange={(e) => { setText(e.target.value); if (!e.target.value) { setSearch(""); setPage(1); } }} placeholder="Order number, return number or customer's name" className={inputClass} />
        <button type="submit" className={secondaryButton}>Search</button>
      </form>

      {error && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{error}</p>}
      {!data && !error && <p role="status">Loading…</p>}
      {data?.returns.length === 0 && <p className={`${panelClass} p-8 text-center`}>{search ? "No returns match your search here." : tab === "closed" ? "No closed returns yet." : "Nothing here right now."}</p>}
      {data?.returns.map((request) => <ReturnCard key={request.id} request={request} refundMethods={data.refundMethods} onChange={load} />)}
      {data && data.pagination.totalPages > 1 && (
        <Pagination currentPage={page} totalPages={data.pagination.totalPages} totalItems={data.pagination.total} pageSize={PAGE_SIZE} onPageChange={setPage} />
      )}
    </div>
  );
};
