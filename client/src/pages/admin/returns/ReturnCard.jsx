import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Package } from "lucide-react";
import { useApp } from "../../../contexts/AppContext.jsx";
import { can } from "../../../helpers/access.js";
import { saveDownload } from "../../../helpers/download.js";
import { photo } from "../../../utils/photo.js";
import * as returnService from "../../../services/returnService.js";
import { hintClass, inputClass, labelClass, panelClass, primaryButton, secondaryButton } from "../notifications/styles.js";

const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const day = (date) => new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const STATUS = {
  REQUESTED: ["New request", "bg-amber-100 text-amber-900"],
  APPROVED: ["Waiting for the parcel", "bg-sky-100 text-sky-900"],
  RECEIVED: ["To refund", "bg-amber-100 text-amber-900"],
  REFUNDED: ["Refunded", "bg-emerald-100 text-emerald-900"],
  REJECTED: ["Rejected", "bg-stone-200 text-stone-800"],
  CANCELLED: ["Cancelled by the customer", "bg-stone-200 text-stone-800"],
};

// Photos need the login, so they are fetched rather than linked.
const ReturnPhoto = ({ id, index }) => {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let made;
    let gone = false;
    returnService.getPhoto(id, index).then(({ data }) => {
      if (gone) return;
      made = URL.createObjectURL(data);
      setUrl(made);
    }).catch(() => setFailed(true));
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, index]);
  if (failed) return <span className="text-xs">Photo {index + 1} couldn't be loaded.</span>;
  if (!url) return <span className="w-20 h-20 rounded-lg bg-stone-100 dark:bg-stone-800 animate-pulse" />;
  return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Customer's photo ${index + 1}`} className="w-20 h-20 rounded-lg object-cover border border-stone-200 dark:border-stone-700" /></a>;
};

/** One return with what the store can do next. `onChange` gets the new state of it. */
export const ReturnCard = ({ request, refundMethods, onChange, showOrder = true }) => {
  const { addNotification, currentUser } = useApp();
  const [mode, setMode] = useState(null); // approve, reject, receive or refund
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState({});
  const [refund, setRefund] = useState({ amount: "", method: "", reference: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, tone] = STATUS[request.status];
  const { order, suggested } = request;
  const restocked = request.items.reduce((sum, item) => sum + item.restockedQty, 0);

  const open = (next) => {
    setMode(next);
    setError("");
    setNote("");
    // Damaged and faulty items normally can't be sold again.
    if (next === "receive") setRestock(Object.fromEntries(request.items.map((i) => [i.id, i.canRestock && ["CHANGED_MIND", "WRONG_ITEM"].includes(request.reason) ? i.qty : 0])));
    if (next === "refund") setRefund({ amount: String(suggested.total || ""), method: request.canRefundOnline ? "RAZORPAY" : request.upiId ? "UPI" : "", reference: "" });
  };
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const body = mode === "receive" ? { restock } : mode === "refund" ? { ...refund, amount: Number(refund.amount) } : { note };
    setBusy(true);
    setError("");
    try {
      const { data } = await returnService.takeStep(request.id, mode, body);
      addNotification("success", data.message);
      setMode(null);
      onChange(data.data);
    } catch (err) {
      setError(err.response?.data?.message || "This couldn't be saved. Please try again.");
    }
    setBusy(false);
  };
  const creditNote = async () => {
    setBusy(true);
    try {
      await saveDownload(() => returnService.getCreditNote(request.id), `${request.creditNoteNumber}.pdf`);
    } catch (err) {
      addNotification("error", err.message);
    }
    setBusy(false);
  };

  const buttons = {
    REQUESTED: [["approve", "Approve", true], ["reject", "Reject"]],
    APPROVED: [["receive", "The items are back", true], ["refund", "Refund without the items"], ["reject", "Reject"]],
    RECEIVED: [["refund", "Record the refund", true], ...(restocked ? [] : [["reject", "Reject"]])],
  }[request.status] ?? [];

  return (
    <article className={`${panelClass} p-4 sm:p-5 space-y-4 text-sm text-stone-700 dark:text-stone-300`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold text-stone-900 dark:text-stone-100">{request.number}</h2>
          <p className="text-xs">
            Asked {day(request.createdAt)}, delivered {day(request.deliveredAt)}
            {request.reportedLate && <span className="font-semibold text-amber-700 dark:text-amber-400"> (later than your policy allows for damage)</span>}
          </p>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${tone}`}>{status}</span>
      </header>

      {showOrder && (
        <p>
          <Link to={`/admin/orders?order=${order.id}`} className="font-semibold underline">{order.orderNumber}</Link> ({rupees(order.grandTotal)}),{" "}
          {can(currentUser, "customers") ? <Link to={`/admin/customers?customer=${order.userId}`} className="underline">{order.fullName}</Link> : order.fullName}, {order.phone}, <span className="break-all">{order.email}</span>
        </p>
      )}

      <ul className="space-y-2">
        {request.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3">
            <span className="w-10 h-10 shrink-0 rounded-lg bg-stone-100 dark:bg-stone-800 overflow-hidden flex items-center justify-center">
              {item.image ? <img src={photo(item.image, 240)} alt="" className="w-full h-full object-cover" /> : <Package className="w-4 h-4 text-stone-500 dark:text-stone-400" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-stone-900 dark:text-stone-100">{item.qty} of {item.ordered} × {item.title}</span>
              <span className="block text-xs">{[item.options, item.sku].filter(Boolean).join(" · ")}{request.receivedAt && ` · ${item.restockedQty} back in stock`}</span>
            </span>
            <span className="tabular-nums">{rupees(item.amount)}</span>
          </li>
        ))}
      </ul>

      <div className="space-y-1">
        <p><span className="font-semibold">Reason:</span> {request.reasonLabel}</p>
        {request.note && <p className="whitespace-pre-line break-words"><span className="font-semibold">Customer:</span> {request.note}</p>}
        {request.upiId && <p><span className="font-semibold">UPI ID for the refund:</span> <span className="break-all">{request.upiId}</span></p>}
        {request.storeNote && <p className="whitespace-pre-line break-words"><span className="font-semibold">Your message:</span> {request.storeNote}</p>}
        {request.status === "REFUNDED" && <p><span className="font-semibold">Refunded:</span> {rupees(request.refundAmount)} by {request.refundMethodLabel}, {day(request.closedAt)}{request.refundReference && `, reference ${request.refundReference}`}</p>}
        {request.handledBy && <p className="text-xs">Last handled by {request.handledBy}</p>}
      </div>
      {request.photos > 0 && <div className="flex flex-wrap gap-2">{Array.from({ length: request.photos }, (_, i) => <ReturnPhoto key={i} id={request.id} index={i} />)}</div>}

      {request.creditNoteNumber && <button type="button" disabled={busy} onClick={creditNote} className={secondaryButton}>Download credit note {request.creditNoteNumber}</button>}
      {!mode && buttons.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {buttons.map(([key, text, main]) => <button key={key} type="button" onClick={() => open(key)} className={main ? primaryButton : secondaryButton}>{text}</button>)}
        </div>
      )}

      {mode && (
        <form onSubmit={submit} noValidate className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-3">
          {["approve", "reject"].includes(mode) && (
            <label className="block">
              <span className={labelClass}>{mode === "approve" ? "Message to the customer (optional)" : "Why not? The customer sees this"}</span>
              <textarea autoFocus rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
              {mode === "approve" && <span className={`${hintClass} block`}>They also get your address and how to label the parcel.</span>}
            </label>
          )}
          {mode === "receive" && (
            <fieldset className="space-y-2">
              <legend className={labelClass}>How many can you sell again? These go back into stock.</legend>
              {request.items.map((item) => (
                <label key={item.id} className="flex items-center gap-3">
                  <select value={restock[item.id]} disabled={!item.canRestock} onChange={(e) => setRestock({ ...restock, [item.id]: Number(e.target.value) })} className={`${inputClass} !w-24`}>
                    {Array.from({ length: item.qty + 1 }, (_, i) => <option key={i} value={i}>{i} of {item.qty}</option>)}
                  </select>
                  <span>{item.title}{!item.canRestock && " (no longer in your products)"}</span>
                </label>
              ))}
            </fieldset>
          )}
          {mode === "refund" && !request.paid && <p className="font-semibold text-red-700 dark:text-red-400">This order isn't marked as paid, so there is nothing to refund.</p>}
          {mode === "refund" && request.paid && (
            <>
              <p>
                {refund.method === "RAZORPAY" ? "Razorpay sends the money back the way the customer paid. It comes out of your Razorpay balance." : "Pay the customer first, then record it here. This doesn't move any money."}
                {" "}Suggested: {rupees(suggested.items)} for the items{suggested.delivery ? ` and ${rupees(suggested.delivery)} for delivery` : ""}.
              </p>
              <div className="grid sm:grid-cols-3 gap-3">
                <label><span className={labelClass}>{refund.method === "RAZORPAY" ? "Amount to send back (₹)" : "Amount you paid back (₹)"}</span><input autoFocus type="number" min="1" max={request.refundLimit} step="1" inputMode="numeric" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} className={inputClass} /><span className={`${hintClass} block`}>Up to {rupees(request.refundLimit)}</span></label>
                <label><span className={labelClass}>Paid by</span>
                  <select value={refund.method} onChange={(e) => setRefund({ ...refund, method: e.target.value })} className={inputClass}>
                    <option value="">Choose</option>
                    {request.canRefundOnline && <option value="RAZORPAY">Razorpay, sent now</option>}
                    {Object.entries(refundMethods).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
                  </select>
                </label>
                {refund.method !== "RAZORPAY" && <label><span className={labelClass}>Payment reference (optional)</span><input maxLength={100} value={refund.reference} onChange={(e) => setRefund({ ...refund, reference: e.target.value })} className={inputClass} /><span className={`${hintClass} block`}>The customer sees this.</span></label>}
              </div>
            </>
          )}
          {error && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy || (mode === "refund" && !request.paid)} className={primaryButton}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {{ approve: "Approve the return", reject: "Reject the return", receive: "Mark as received", refund: refund.method === "RAZORPAY" ? `Send ${rupees(refund.amount)} back now` : "I've paid it back" }[mode]}
            </button>
            <button type="button" onClick={() => setMode(null)} className={secondaryButton}>Back</button>
          </div>
        </form>
      )}
    </article>
  );
};
