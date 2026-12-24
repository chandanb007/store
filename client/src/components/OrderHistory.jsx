import React, { useCallback, useEffect, useRef, useState } from "react";
import { photo } from "../utils/photo.js";
import { Link, useNavigate } from "react-router-dom";
import { ChevronDown, CreditCard, Loader2, Package, RefreshCw, RotateCcw, ShoppingBag, Star, Truck, Undo2, XCircle } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import * as orderService from "../services/public/orderService.js";
import * as cartService from "../services/public/cartService.js";
import { InvoiceButton } from "./InvoiceButton.jsx";
import { ReturnForm } from "./ReturnForm.jsx";
import { ReturnStatus } from "./ReturnStatus.jsx";

const PAGE = 10;

const STATUS = {
  PENDING: ["Order placed", "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"],
  PAID: ["Confirmed", "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200"],
  PROCESSING: ["Being packed", "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200"],
  SHIPPED: ["Shipped", "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200"],
  DELIVERED: ["Delivered", "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"],
  CANCELLED: ["Cancelled", "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200"],
};
const PAYMENT_METHOD = { COD: "Cash on delivery", RAZORPAY: "Online payment", CARD: "Card", UPI: "UPI", NET_BANKING: "Net banking", WALLET: "Wallet" };

const FILTERS = [
  ["all", "All", () => true],
  ["active", "In progress", (o) => !["DELIVERED", "CANCELLED"].includes(o.status)],
  ["delivered", "Delivered", (o) => o.status === "DELIVERED"],
  ["cancelled", "Cancelled", (o) => o.status === "CANCELLED"],
];

const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const day = (date) => new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const action =
  "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-60 disabled:cursor-wait";

const reviewLink = (item) => `/product/${item.productId}${item.variantId ? `?option=${item.variantId}` : ""}#reviews`;

const Thumb = ({ item, size = "w-12 h-12" }) => (
  <span className={`${size} shrink-0 rounded-lg bg-stone-100 dark:bg-stone-800 overflow-hidden flex items-center justify-center`}>
    {item.image ? <img src={photo(item.image, 240)} alt="" loading="lazy" className="w-full h-full object-cover" /> : <Package className="w-5 h-5 text-stone-500 dark:text-stone-400" />}
  </span>
);

const Row = ({ label, children, strong }) => (
  <div className={`flex justify-between gap-4 ${strong ? "pt-2 border-t border-stone-100 dark:border-stone-800 font-bold text-stone-900 dark:text-white" : ""}`}>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

const paymentText = (order) => {
  const method = PAYMENT_METHOD[order.payment?.paymentMethod] ?? "Not recorded";
  const status = order.payment?.paymentStatus;
  if (status === "SUCCESS" && order.payment.refundedAmount) return `${method}, paid, ${rupees(order.payment.refundedAmount)} refunded`;
  if (status === "SUCCESS") return `${method}, paid`;
  if (status === "REFUNDED") return `${method}, refunded`;
  if (status === "FAILED" && order.payment.paymentMethod === "RAZORPAY") return `${method}, not paid`;
  if (status === "FAILED") return `${method}, payment failed`;
  return order.status === "CANCELLED" ? method : `${method}, not paid yet`;
};

const OrderCard = ({ order, onCancel, onBuyAgain, onReload, busy }) => {
  const { addNotification } = useApp();
  const [returning, setReturning] = useState(false);
  const [open, setOpen] = useState(false);
  const online = order.payment?.paymentMethod === "RAZORPAY";
  const toPay = online && order.status === "PENDING" && order.payment.paymentStatus === "PENDING";
  const [label, tone] = toPay ? ["Waiting for payment", STATUS.PENDING[1]] : STATUS[order.status] ?? [order.status, STATUS.PENDING[1]];
  const units = order.items.reduce((sum, item) => sum + item.qty, 0);
  const first = order.items[0];
  const more = order.items.length - 1;

  return (
    <li className="border border-stone-200 dark:border-stone-700 rounded-xl p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <p className="text-sm font-bold text-stone-900 dark:text-stone-100">{order.orderNumber}</p>
          <p className="text-xs text-stone-500 dark:text-stone-400">Placed {day(order.createdAt)}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${tone}`}>{label}</span>
          <span className="text-sm font-bold text-stone-900 dark:text-white tabular-nums">{rupees(order.grandTotal)}</span>
        </div>
      </div>

      {first && (
        <div className="flex items-center gap-3">
          <Thumb item={first} />
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-stone-800 dark:text-stone-200 truncate capitalize">
              {first.productTitle}{more > 0 && ` and ${more} more`}
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">{units} item{units === 1 ? "" : "s"}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {toPay && <Link to={`/pay/${order.orderNumber}`} state={{ payNow: true }} className={`${action} !bg-gold-500 !border-gold-500 !text-stone-950`}><CreditCard className="w-3.5 h-3.5" /> Pay now</Link>}
        <Link to={`/tracking/${order.orderNumber}`} className={action}><Truck className="w-3.5 h-3.5" /> Track</Link>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={action}>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} /> Details
        </button>
        <InvoiceButton order={order} label="Invoice" iconClassName="w-3.5 h-3.5" className={action} />
        <button type="button" onClick={() => onBuyAgain(order)} disabled={busy} className={action}>
          <RotateCcw className="w-3.5 h-3.5" /> Buy again
        </button>
        {order.status === "DELIVERED" && order.items.length === 1 && first.productId && (
          <Link to={reviewLink(first)} className={action}><Star className="w-3.5 h-3.5" /> Review</Link>
        )}
        {order.returnInfo && (
          <button type="button" onClick={() => setReturning(!returning)} aria-expanded={returning} className={action}>
            <Undo2 className="w-3.5 h-3.5" /> Return items
          </button>
        )}
        {(order.status === "PENDING" || (online && order.status === "PAID")) && (
          <button type="button" onClick={() => onCancel(order)} disabled={busy} className={`${action} !text-red-600 dark:!text-red-400`}>
            <XCircle className="w-3.5 h-3.5" /> Cancel order
          </button>
        )}
      </div>

      {returning && order.returnInfo && (
        <ReturnForm
          order={order}
          onClose={() => setReturning(false)}
          onDone={(message) => { setReturning(false); addNotification("success", message); onReload(); }}
        />
      )}
      {order.returns.map((request) => <ReturnStatus key={request.id} request={request} order={order} onChanged={onReload} />)}

      {open && (
        <div className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-5 text-sm text-stone-600 dark:text-stone-300">
          <ul className="space-y-3">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center gap-3">
                <Thumb item={item} size="w-10 h-10" />
                <div className="min-w-0 flex-1">
                  {item.productId ? (
                    <Link to={`/product/${item.productId}${item.variantId ? `?option=${item.variantId}` : ""}`} className="block font-semibold text-stone-800 dark:text-stone-200 hover:underline capitalize">{item.productTitle}</Link>
                  ) : (
                    <p className="font-semibold text-stone-800 dark:text-stone-200 capitalize">{item.productTitle}</p>
                  )}
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {item.options && `${item.options} · `}{item.qty} × {rupees(item.unitPrice)}
                  </p>
                  {order.status === "DELIVERED" && item.productId && (
                    <Link to={reviewLink(item)} className="text-xs font-semibold underline">Review this product</Link>
                  )}
                </div>
                <span className="font-semibold tabular-nums">{rupees(item.totalPrice)}</span>
              </li>
            ))}
          </ul>
          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <p className="text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">Delivery address</p>
              <p className="font-semibold text-stone-800 dark:text-stone-200">{order.fullName}</p>
              <p>{[order.addressLine1, order.addressLine2, order.city].filter(Boolean).join(", ")}</p>
              <p>{order.state} {order.postalCode}</p>
              <p>Phone {order.phone}</p>
              <p className="text-sm font-medium text-stone-700 dark:text-stone-300 mt-4 mb-1">Payment</p>
              <p>{paymentText(order)}</p>
            </div>
            <dl className="space-y-1.5 tabular-nums">
              <Row label="Items">{rupees(order.subtotal)}</Row>
              {order.discount > 0 && <Row label={order.couponCode ? `Discount (${order.couponCode})` : "Discount"}>−{rupees(order.discount)}</Row>}
              <Row label="Delivery">{order.shippingCharge ? rupees(order.shippingCharge) : "Free"}</Row>
              <Row label="Total" strong>{rupees(order.grandTotal)}</Row>
            </dl>
          </div>
        </div>
      )}
    </li>
  );
};

// The signed-in shopper's own orders. Loads each time it's opened, so an
// order placed a moment ago is always there.
export const OrderHistory = () => {
  const { addNotification, getUserCart } = useApp();
  const navigate = useNavigate();
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [busyId, setBusyId] = useState(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const response = await orderService.getOrders();
      if (request !== latest.current) return;
      setOrders(response.data.data ?? []);
      setError(null);
    } catch (err) {
      if (request !== latest.current) return;
      setError(err.response?.data?.message || "We couldn't load your orders. Please try again.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, []);

  // Also refresh on returning to the tab, as the store may have moved an order on.
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => {
      latest.current += 1;
      window.removeEventListener("focus", load);
    };
  }, [load]);

  const cancel = async (order) => {
    if (!window.confirm(`Cancel order ${order.orderNumber}? This can't be undone.${order.payment?.paymentStatus === "SUCCESS" ? " Your payment goes back to the way you paid, which usually takes 5 to 7 working days." : ""}`)) return;
    setBusyId(order.id);
    try {
      await orderService.cancelOrder(order.id);
      addNotification("success", `Order ${order.orderNumber} has been cancelled.`);
    } catch (err) {
      addNotification("error", err.response?.data?.message || "The order couldn't be cancelled.");
    }
    await load();
    setBusyId(null);
  };

  // Adds what's still sold, one line at a time, so one sold-out item doesn't
  // block the rest.
  const buyAgain = async (order) => {
    setBusyId(order.id);
    let added = 0;
    for (const item of order.items) {
      try {
        if (!item.variantId) throw new Error("no longer sold");
        await cartService.addToCart({ cartItems: [{ variantId: item.variantId, qty: item.qty }] });
        added += 1;
      } catch (err) {
        addNotification("error", err.response?.data?.message || `${item.productTitle} is no longer available.`);
      }
    }
    setBusyId(null);
    if (added) {
      await getUserCart();
      navigate("/cart");
    }
  };

  const list = orders ?? [];
  const visible = list.filter(FILTERS.find(([key]) => key === filter)[2]);

  return (
    <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-5 sm:p-6 rounded-2xl shadow-sm space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-white">My orders</h2>
        <button type="button" onClick={load} disabled={loading} className={action}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {error && (
        <div role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}{" "}
          <button type="button" onClick={load} className="underline font-semibold cursor-pointer">Try again</button>
        </div>
      )}

      {orders === null && loading && (
        <p role="status" className="flex items-center gap-2 py-8 text-sm text-stone-500 dark:text-stone-400">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading your orders…
        </p>
      )}

      {orders && list.length === 0 && (
        <div className="py-12 text-center space-y-3">
          <ShoppingBag className="w-9 h-9 mx-auto text-stone-300 dark:text-stone-400" />
          <p className="text-sm text-stone-500 dark:text-stone-400">You haven't placed an order yet.</p>
          <Link to="/shop" className="btn-primary">
            Start shopping
          </Link>
        </div>
      )}

      {list.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter orders">
            {FILTERS.map(([key, label, match]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => { setFilter(key); setShown(PAGE); }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ${
                  filter === key
                    ? "bg-stone-900 border-stone-900 text-white dark:bg-stone-100 dark:border-stone-100 dark:text-stone-900"
                    : "border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300"
                }`}
              >
                {label} <span className="opacity-60">{list.filter(match).length}</span>
              </button>
            ))}
          </div>
          {visible.length === 0 ? (
            <p className="py-8 text-center text-sm text-stone-500 dark:text-stone-400">No orders here.</p>
          ) : (
            <ul className="space-y-3">
              {visible.slice(0, shown).map((order) => (
                <OrderCard key={order.id} order={order} onCancel={cancel} onBuyAgain={buyAgain} onReload={load} busy={busyId === order.id} />
              ))}
            </ul>
          )}
          {visible.length > shown && (
            <button type="button" onClick={() => setShown(shown + PAGE)} className={`${action} w-full justify-center`}>
              Show more ({visible.length - shown} left)
            </button>
          )}
        </>
      )}
    </div>
  );
};
