import { useState } from "react";
import { Loader2 } from "lucide-react";
import * as returnService from "../services/returnService.js";

const input =
  "w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-sm text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-gold-500/40 focus:border-gold-500";
const label = "block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1";
const MAX_PHOTOS = 4;
const MAX_SIZE = 5 * 1024 * 1024;

/** Asks for a return of a delivered order. `order.returnInfo` says what is still possible. */
export const ReturnForm = ({ order, onDone, onClose }) => {
  const { left, reasons, until } = order.returnInfo;
  const items = order.items.filter((item) => left[item.id] > 0);
  const [qty, setQty] = useState(items.length === 1 ? { [items[0].id]: 1 } : {});
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [upiId, setUpiId] = useState("");
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsPhoto = reasons.find((r) => r.key === reason)?.needsPhoto;

  const choosePhotos = (event) => {
    const files = [...event.target.files];
    setPhotos(files);
    if (files.length > MAX_PHOTOS) setError(`Choose up to ${MAX_PHOTOS} photos.`);
    else if (files.some((file) => file.size > MAX_SIZE)) setError("Each photo must be 5 MB or smaller.");
    else setError("");
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const chosen = Object.entries(qty).filter(([, n]) => n > 0).map(([id, n]) => ({ orderItemId: Number(id), qty: n }));
    if (!chosen.length) return setError("Choose what you'd like to return.");
    if (!reason) return setError("Choose why you're returning it.");
    if (needsPhoto && !photos.length) return setError("Add at least one photo that shows the problem.");
    if (photos.length > MAX_PHOTOS || photos.some((file) => file.size > MAX_SIZE)) return setError(`Choose up to ${MAX_PHOTOS} photos of 5 MB or less.`);
    setBusy(true);
    setError("");
    try {
      const { data } = await returnService.createReturn(order.id, { items: chosen, reason, note, upiId }, photos);
      return onDone(data.message);
    } catch (err) {
      setError(err.response?.data?.message || "Your request couldn't be sent. Please try again.");
    }
    setBusy(false);
    return undefined;
  };

  return (
    <form onSubmit={submit} noValidate className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 space-y-4 text-sm text-stone-700 dark:text-stone-300">
      <div>
        <h3 className="font-bold text-stone-900 dark:text-white">Return items</h3>
        <p className="text-xs">You can ask until {new Date(until).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}. We'll check your request and email you.</p>
      </div>

      <fieldset className="space-y-2">
        <legend className={label}>What are you returning?</legend>
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-3">
            <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
              <input type="checkbox" checked={qty[item.id] > 0} onChange={(e) => setQty({ ...qty, [item.id]: e.target.checked ? 1 : 0 })} className="w-4 h-4 accent-gold-600 shrink-0" />
              <span className="min-w-0">
                <span className="block truncate font-semibold text-stone-800 dark:text-stone-200 capitalize">{item.productTitle}</span>
                {item.options && <span className="block text-xs">{item.options}</span>}
              </span>
            </label>
            {left[item.id] > 1 && qty[item.id] > 0 && (
              <select aria-label={`How many of ${item.productTitle}`} value={qty[item.id]} onChange={(e) => setQty({ ...qty, [item.id]: Number(e.target.value) })} className={`${input} !w-24`}>
                {Array.from({ length: left[item.id] }, (_, i) => <option key={i} value={i + 1}>{i + 1} of {left[item.id]}</option>)}
              </select>
            )}
          </div>
        ))}
      </fieldset>

      <label className="block">
        <span className={label}>Why?</span>
        <select value={reason} onChange={(e) => setReason(e.target.value)} className={input}>
          <option value="">Choose a reason</option>
          {reasons.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
        </select>
      </label>
      <label className="block">
        <span className={label}>{needsPhoto ? "What's wrong? (optional)" : "Anything else? (optional)"}</span>
        <textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={input} />
      </label>
      <label className="block">
        <span className={label}>Photos of the problem{needsPhoto ? "" : " (optional)"}</span>
        <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif,image/gif" onChange={choosePhotos} className="block w-full text-xs file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-stone-200 dark:file:bg-stone-700 file:text-stone-800 dark:file:text-stone-100 file:font-semibold file:cursor-pointer" />
        <span className="block mt-1 text-xs text-stone-500 dark:text-stone-400">Up to {MAX_PHOTOS}, 5 MB each. Only our team sees them.</span>
      </label>
      <label className="block">
        <span className={label}>Your UPI ID for the refund (optional)</span>
        <input value={upiId} maxLength={100} placeholder="name@bank" autoCapitalize="none" autoComplete="off" onChange={(e) => setUpiId(e.target.value)} className={input} />
        <span className="block mt-1 text-xs text-stone-500 dark:text-stone-400">We never ask for your UPI PIN, a password or a code.</span>
      </label>

      {error && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="btn-primary">
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {busy ? "Sending…" : "Ask for the return"}
        </button>
        <button type="button" onClick={onClose} className="btn-outline">Close</button>
      </div>
    </form>
  );
};
