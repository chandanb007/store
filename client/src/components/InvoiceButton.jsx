import React, { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import { getInvoice } from "../services/public/orderService.js";

// With responseType "blob", error bodies arrive as a blob of JSON too.
const errorMessage = async (error) => {
  try {
    return JSON.parse(await error.response.data.text()).message;
  } catch {
    return null;
  }
};

// Downloads an order's PDF invoice. Cancelled orders have none, so nothing
// is shown for them.
export const InvoiceButton = ({ order, className = "", label = "Download invoice", iconClassName = "w-4 h-4" }) => {
  const { addNotification } = useApp();
  const [busy, setBusy] = useState(false);

  if (!order?.id || order.status === "CANCELLED") return null;

  const download = async (event) => {
    event.stopPropagation(); // the admin list opens the order on a row click
    if (busy) return;
    setBusy(true);
    try {
      const response = await getInvoice(order.id);
      const name = /filename="([^"]+)"/.exec(response.headers["content-disposition"] ?? "")?.[1];
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = name ?? `invoice-${order.orderNumber ?? order.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error) {
      addNotification("error", (await errorMessage(error)) || "The invoice couldn't be downloaded. Please try again.");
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
