import { useEffect, useState } from "react";
import { AlertTriangle, BrushCleaning, CheckCircle2, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import * as cacheService from "../../../services/admin/cacheService.js";
import { panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";

const messageOf = (err) => err.response?.data?.message || "The connection was lost. Please try again.";
const sizeText = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const when = (date) => new Date(date).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const total = (caches) => caches.reduce((sum, c) => sum + (c.bytes ?? 0), 0);
const isEmpty = (cache) => cache.count === 0;

// Copies the store makes again by itself. Sign-in, cart, wishlist and drafts are left alone.
const forgetInBrowser = () => ["ht_theme_config", "ht_addresses"].forEach((key) => localStorage.removeItem(key));

const CacheRow = ({ cache, checked, onChange, disabled }) => {
  const empty = isEmpty(cache);
  return (
    <li>
      <label className={`flex items-start gap-3 p-4 ${disabled || empty ? "" : "cursor-pointer hover:bg-stone-50 dark:hover:bg-stone-800/40"}`}>
        <input type="checkbox" checked={checked} disabled={disabled || empty} onChange={onChange} className="mt-1 w-4 h-4 accent-gold-600 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="font-semibold text-stone-900 dark:text-stone-100">{cache.title}</span>
          <span className="block text-xs text-stone-600 dark:text-stone-400">{cache.about}</span>
        </span>
        <span className="text-right shrink-0">
          <span className="block font-semibold tabular-nums text-stone-900 dark:text-stone-100">{empty ? "Empty" : cache.bytes != null ? sizeText(cache.bytes) : ""}</span>
          {!empty && cache.unit && <span className="block text-xs tabular-nums text-stone-500 dark:text-stone-400">{plural(cache.count, cache.unit)}</span>}
        </span>
      </label>
    </li>
  );
};

/** Clears what the store keeps to be faster, and leftover files. Developer mode only. */
export const ClearCache = () => {
  const [data, setData] = useState(null);
  const [ticked, setTicked] = useState({}); // key -> chosen by hand
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null);
  const [confirming, setConfirming] = useState(false);

  const load = async () => {
    setBusy("load");
    setError("");
    try {
      setData((await cacheService.getCaches()).data.data);
    } catch (err) {
      setError(messageOf(err));
    }
    setBusy("");
  };
  useEffect(() => { load(); }, []);

  if (!data) return error ? <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p> : <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Loading…</p>;

  const { caches, history } = data;
  const isTicked = (cache) => !isEmpty(cache) && (ticked[cache.key] ?? !cache.lasting);
  const chosen = caches.filter(isTicked);
  const lasting = chosen.filter((c) => c.lasting);

  const clear = async () => {
    setConfirming(false);
    setBusy("clear");
    setError("");
    setResult(null);
    try {
      const { data: reply } = await cacheService.clearCaches(chosen.map((c) => c.key));
      if (chosen.some((c) => c.key === "browser")) forgetInBrowser();
      setResult(reply.data);
      setData(reply.data);
      setTicked({});
    } catch (err) {
      setError(messageOf(err));
    }
    setBusy("");
  };

  const problems = result?.cleared.filter((c) => c.problem) ?? [];
  const done = result?.cleared.filter((c) => !c.problem) ?? [];
  const GROUPS = [
    ["Safe to clear", "The store makes these again by itself when it needs them.", caches.filter((c) => !c.lasting)],
    ["Can't be brought back", "Not ticked for you. Clear these only if you no longer need them.", caches.filter((c) => c.lasting)],
  ];

  return (
    <div className="max-w-3xl space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"><BrushCleaning aria-hidden="true" className="w-5 h-5 text-gold-700 dark:text-gold-400" /> Clear Cache</h1>
          <p>Removes saved copies and temporary files. Use it when the store shows something old.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={Boolean(busy)} onClick={load} className={secondaryButton}><RefreshCw aria-hidden="true" className={`w-4 h-4 ${busy === "load" ? "animate-spin" : ""}`} /> Check again</button>
          <button type="button" disabled={Boolean(busy) || !chosen.length} onClick={() => (lasting.length ? setConfirming(true) : clear())} className={primaryButton}>
            {busy === "clear" ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <BrushCleaning aria-hidden="true" className="w-4 h-4" />}
            {busy === "clear" ? "Clearing…" : `Clear selected${total(chosen) ? ` (${sizeText(total(chosen))})` : ""}`}
          </button>
        </div>
      </div>

      {error && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{error}</p>}
      {result && (
        <div role="status" className={`${panelClass} p-4 space-y-1`}>
          {done.length > 0 && (
            <p className="flex items-start gap-2"><CheckCircle2 aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span><strong className="text-stone-900 dark:text-stone-100">Cleared{result.bytes > 0 && `, ${sizeText(result.bytes)} freed`}.</strong> {done.map((c) => c.title).join(", ")}.</span></p>
          )}
          {problems.map((c) => (
            <p key={c.key} className="flex items-start gap-2"><AlertTriangle aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-amber-700 dark:text-amber-400" /> <span><strong className="text-stone-900 dark:text-stone-100">{c.title}:</strong> {c.problem}</span></p>
          ))}
        </div>
      )}

      {GROUPS.map(([title, about, list]) => (
        <section key={title} aria-label={title} className="space-y-2">
          <div>
            <h2 className="font-semibold text-stone-900 dark:text-stone-100">{title}</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">{about}</p>
          </div>
          <ul className={`${panelClass} overflow-hidden divide-y divide-stone-100 dark:divide-stone-800`}>
            {list.map((cache) => (
              <CacheRow key={cache.key} cache={cache} checked={isTicked(cache)} disabled={Boolean(busy)} onChange={(e) => setTicked({ ...ticked, [cache.key]: e.target.checked })} />
            ))}
          </ul>
        </section>
      ))}

      <p className="flex items-start gap-2 text-xs text-stone-600 dark:text-stone-400"><ShieldCheck aria-hidden="true" className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" /> Never touched: products, orders, customers, uploaded photos, return photos, saved settings and backups.</p>

      {history.length > 0 && (
        <section aria-label="Last cleared" className="space-y-1">
          <h2 className="font-semibold text-stone-900 dark:text-stone-100">Last cleared</h2>
          <ul className="space-y-1 text-xs">
            {history.map((h) => <li key={h.at}><span className="tabular-nums text-stone-500 dark:text-stone-400">{when(h.at)}</span> · {h.titles.join(", ") || "Nothing"}{h.bytes > 0 && ` · ${sizeText(h.bytes)}`}</li>)}
          </ul>
        </section>
      )}

      {confirming && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4" onKeyDown={(e) => e.key === "Escape" && setConfirming(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="clear-title" className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 p-6 shadow-xl space-y-3 text-sm text-stone-700 dark:text-stone-300">
            <h2 id="clear-title" className="text-base font-semibold text-stone-900 dark:text-stone-100">Delete these for good?</h2>
            <ul className="list-disc pl-5">{lasting.map((c) => <li key={c.key}>{c.title} ({plural(c.count, c.unit)})</li>)}</ul>
            <p>They can't be brought back.{chosen.length > lasting.length && " The other things you ticked are cleared too."}</p>
            <div className="flex justify-end gap-2">
              <button type="button" autoFocus onClick={() => setConfirming(false)} className={secondaryButton}>Cancel</button>
              <button type="button" onClick={clear} className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold cursor-pointer">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
