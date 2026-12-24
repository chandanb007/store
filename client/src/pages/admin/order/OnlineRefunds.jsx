import { useState } from "react";
import { useApp } from "../../../contexts/AppContext.jsx";
import * as paymentService from "../../../services/adminPaymentService.js";
import { secondaryButton } from "../notifications/styles.js";

const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const STATUS = { QUEUED: "waiting to be sent", PENDING: "on its way", PROCESSED: "sent", FAILED: "failed" };

/** Refunds sent through Razorpay for one order, and what to do when one failed. */
export const OnlineRefunds = ({ payment, onDone }) => {
  const { addNotification } = useApp();
  const [busy, setBusy] = useState(false);
  if (!payment.refunds?.length) return null;
  const resolve = async (refund, action) => {
    if (action === "paid" && !window.confirm(`Have you paid ${rupees(refund.amount)} back to the customer yourself?`)) return;
    setBusy(true);
    try {
      addNotification("success", (await paymentService.resolveRefund(refund.id, action)).data.message);
    } catch (err) {
      addNotification("error", err.response?.data?.message || "This couldn't be saved. Please try again.");
    }
    setBusy(false);
    onDone();
  };
  return (
    <ul className="space-y-2 text-xs">
      {payment.refunds.map((refund) => (
        <li key={refund.id} className="space-y-2">
          <p className="flex justify-between gap-3"><span className="text-stone-500 dark:text-stone-400">Refund</span><span className={`font-medium ${refund.status === "FAILED" ? "text-red-700 dark:text-red-400" : ""}`}>{rupees(refund.amount)}, {STATUS[refund.status]}</span></p>
          {refund.error && <p className={refund.status === "FAILED" ? "text-red-700 dark:text-red-400" : "text-stone-500 dark:text-stone-400"}>{refund.error}</p>}
          {refund.status === "FAILED" && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => resolve(refund, "retry")} className={secondaryButton}>Send it again</button>
              <button type="button" disabled={busy} onClick={() => resolve(refund, "paid")} className={secondaryButton}>I paid it another way</button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};
