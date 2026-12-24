import { useState } from "react";
import { useApp } from "../contexts/AppContext.jsx";
import { saveDownload } from "../helpers/download.js";
import * as returnService from "../services/returnService.js";

const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const STATUS = {
  REQUESTED: ["Return requested", "We'll look at it and email you. Please keep the items until then."],
  APPROVED: ["Return approved", "Pack the items well and send them to the address below."],
  RECEIVED: ["We have your items", "Your refund is next."],
  REFUNDED: ["Refunded", ""],
  REJECTED: ["Return not accepted", ""],
  CANCELLED: ["Return cancelled", ""],
};

/** Where one of the customer's returns is. */
export const ReturnStatus = ({ request, order, onChanged }) => {
  const { addNotification } = useApp();
  const [busy, setBusy] = useState(false);
  const [title, text] = STATUS[request.status];
  const items = request.items.map((item) => `${item.qty} × ${order.items.find((line) => line.id === item.orderItemId)?.productTitle ?? "item"}`).join(", ");

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      addNotification("error", error.response?.data?.message || error.message);
    }
    setBusy(false);
  };
  const cancel = () => run(async () => {
    if (!window.confirm("Cancel this return? You keep the items.")) return;
    const { data } = await returnService.cancelReturn(request.id);
    addNotification("success", data.message);
    await onChanged();
  });
  const link = "underline font-semibold cursor-pointer disabled:opacity-60";

  return (
    <div className="p-3 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 text-xs text-stone-600 dark:text-stone-300 space-y-1">
      <p className="flex flex-wrap justify-between gap-x-3">
        <span className="font-bold text-stone-900 dark:text-white">
          {request.status === "REFUNDED" ? `Refunded ${rupees(request.refundAmount)} by ${request.refundMethod}` : title}
        </span>
        <span>{request.number}</span>
      </p>
      <p>{items}</p>
      {text && <p>{text}</p>}
      {request.sendTo && <p><span className="font-semibold">Send to:</span> {request.sendTo}. Write {request.number} on the parcel.</p>}
      {request.refundReference && <p>Payment reference: {request.refundReference}</p>}
      {request.storeNote && <p><span className="font-semibold">Message from us:</span> <span className="whitespace-pre-line break-words">{request.storeNote}</span></p>}
      {["REQUESTED", "APPROVED"].includes(request.status) && <button type="button" disabled={busy} onClick={cancel} className={link}>Cancel this return</button>}
      {request.hasCreditNote && <button type="button" disabled={busy} onClick={() => run(() => saveDownload(() => returnService.getCreditNote(request.id), `credit-note-${request.number}.pdf`))} className={link}>Download credit note</button>}
    </div>
  );
};
