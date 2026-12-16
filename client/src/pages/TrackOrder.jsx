import React, { useCallback, useEffect, useRef, useState } from "react";
import { photo } from "../utils/photo.js";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { Ban, Check, Loader2, MapPin, Package, RefreshCw } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import { getTracking } from "../services/public/orderService.js";

const when = (date) =>
  new Date(date).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

const HEADLINES = {
  PENDING: "We've received your order",
  PAID: "Your order is confirmed",
  PROCESSING: "Your order is being packed",
  SHIPPED: "Your order is on its way",
  DELIVERED: "Your order has been delivered",
  CANCELLED: "This order was cancelled",
};

const Card = ({ children, className = "" }) => (
  <section className={`bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 sm:p-6 ${className}`}>
    {children}
  </section>
);

const Message = ({ title, text, children }) => (
  <div className="max-w-md mx-auto px-4 py-20 text-center">
    <Package className="w-10 h-10 mx-auto text-stone-300 dark:text-stone-600" />
    <h1 className="mt-4 font-serif text-2xl font-bold text-stone-900 dark:text-white">{title}</h1>
    <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">{text}</p>
    <div className="mt-6 flex justify-center gap-3">{children}</div>
  </div>
);

const primaryButton = "inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-bold text-sm cursor-pointer";

// Where an order is. Opened by the invoice's QR code (?t=code, no sign-in
// needed) or by a signed-in shopper from their order history.
export const TrackOrder = () => {
  const { orderNumber } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { currentUser } = useApp();
  const code = searchParams.get("t") ?? "";
  const canLoad = Boolean(code || currentUser);

  const [tracking, setTracking] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const response = await getTracking(orderNumber, code);
      if (request !== latest.current) return;
      setTracking(response.data.data);
      setError(null);
    } catch (err) {
      if (request !== latest.current) return;
      setError({
        missing: err.response?.status === 404,
        text: err.response?.data?.message || "We couldn't reach the store. Please try again.",
      });
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [orderNumber, code]);

  useEffect(() => {
    setTracking(null);
    setError(null);
    if (canLoad) load();
    return () => { latest.current += 1; };
  }, [load, canLoad, currentUser?.id]);

  const signIn = (
    <Link to={`/account?next=${encodeURIComponent(location.pathname + location.search)}`} className={primaryButton}>
      Sign in
    </Link>
  );

  if (!canLoad) {
    return (
      <Message title="Track your order" text={`Sign in to see where order ${orderNumber} is, or scan the QR code on its invoice.`}>
        {signIn}
      </Message>
    );
  }
  if (!tracking && error) {
    return (
      <Message title={error.missing ? "Order not found" : "Something went wrong"} text={error.text}>
        {error.missing
          ? currentUser
            ? <Link to="/account?tab=orders" className={primaryButton}>My orders</Link>
            : signIn
          : <button type="button" onClick={load} className={primaryButton}><RefreshCw className="w-4 h-4" /> Try again</button>}
      </Message>
    );
  }
  if (!tracking) {
    return (
      <p className="flex items-center justify-center gap-2 py-24 text-sm text-stone-500" role="status">
        <Loader2 className="w-4 h-4 animate-spin" /> Finding your order…
      </p>
    );
  }

  const { steps, items, payOnDelivery } = tracking;
  const current = steps.findLastIndex((step) => step.done);

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">
            Order {tracking.orderNumber} · placed {when(tracking.placedAt)}
          </p>
          <h1 className="mt-1 font-serif text-2xl sm:text-3xl font-bold text-stone-900 dark:text-white">
            {HEADLINES[tracking.status] ?? "Order status"}
          </h1>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-600 dark:text-stone-300 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error.text} Showing the last status we have.</p>}

      <Card>
        <ol>
          {steps.map((step, index) => {
            const cancelled = step.status === "CANCELLED";
            const last = index === steps.length - 1;
            return (
              <li key={step.status} aria-current={index === current ? "step" : undefined} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center border-2 ${
                      cancelled
                        ? "bg-red-600 border-red-600 text-white"
                        : step.done
                          ? "bg-emerald-600 border-emerald-600 text-white"
                          : "border-stone-300 dark:border-stone-700"
                    }`}
                  >
                    {cancelled ? <Ban className="w-3.5 h-3.5" /> : step.done && <Check className="w-3.5 h-3.5" />}
                  </span>
                  {!last && <span className={`w-0.5 flex-1 min-h-8 ${index < current ? "bg-emerald-600" : "bg-stone-200 dark:bg-stone-700"}`} />}
                </div>
                <div className={last ? "pt-0.5" : "pt-0.5 pb-5"}>
                  <p className={`text-sm ${index === current ? "font-bold" : "font-semibold"} ${step.done ? "text-stone-900 dark:text-stone-100" : "text-stone-400 dark:text-stone-500"}`}>
                    {step.label}
                    {!step.done && <span className="sr-only"> (not yet)</span>}
                  </p>
                  {step.at && <p className="text-xs text-stone-500 dark:text-stone-400">{when(step.at)}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      </Card>

      <Card className="space-y-4">
        <p className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
          <MapPin className="w-4 h-4 text-stone-400" /> {tracking.status === "DELIVERED" ? "Delivered to" : tracking.status === "CANCELLED" ? "Was going to" : "Delivering to"} {tracking.destination}
        </p>
        {payOnDelivery > 0 && (
          <p className="text-sm text-stone-600 dark:text-stone-300">
            To pay on delivery: <strong className="text-stone-900 dark:text-white">₹{payOnDelivery.toLocaleString("en-IN")}</strong>
          </p>
        )}
        <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 pt-3 pb-3 last:pb-0">
              <div className="w-12 h-12 shrink-0 rounded-lg bg-stone-100 dark:bg-stone-800 overflow-hidden flex items-center justify-center">
                {item.image ? <img src={photo(item.image, 240)} alt="" className="w-full h-full object-cover" /> : <Package className="w-5 h-5 text-stone-400" />}
              </div>
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-stone-900 dark:text-stone-100">{item.title}</p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {item.options && `${item.options} · `}Qty {item.qty}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};
