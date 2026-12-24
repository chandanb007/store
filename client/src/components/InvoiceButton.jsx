import React, { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import { getInvoice } from "../services/public/orderService.js";
import { saveDownload } from "../helpers/download.js";

// Downloads an order's PDF invoice. Cancelled orders have none, so nothing
// is shown for them.
export const InvoiceButton = ({ order, className = "", label = "Download invoice", iconClassName = "w-4 h-4" }) => {
  const { addNotification } = useApp();
  const [busy, setBusy] = useState(false);

  if (!order?.id || order.status === "CANCELLED") return null;
  // A GST invoice is made when the order ships.
  if (order.sellerGstin && !["SHIPPED", "DELIVERED"].includes(order.status)) return null;

  const download = async (event) => {
    event.stopPropagation(); // the admin list opens the order on a row click
    if (busy) return;
    setBusy(true);
    try {
      await saveDownload(() => getInvoice(order.id), `invoice-${order.orderNumber ?? order.id}.pdf`);
    } catch (error) {
      addNotification("error", error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={download}
      disabled={busy}
      title="Download invoice (PDF)"
      aria-label={label || "Download invoice"}
      className={`cursor-pointer disabled:opacity-60 disabled:cursor-wait ${className}`}
    >
      {busy ? <Loader2 className={`${iconClassName} animate-spin`} /> : <Download className={iconClassName} />}
      {label && (busy ? "Preparing…" : label)}
    </button>
  );
};
