import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, CreditCard, Loader2, XCircle } from "lucide-react";
import { loadRazorpay } from "../helpers/razorpay.js";
import * as paymentService from "../services/public/paymentService.js";

const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const time = (date) => new Date(date).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const messageOf = (err) => err.response?.data?.message || (err.isAxiosError ? "The connection was lost. Please try again." : err.message);
const mainButton = "btn-primary w-full";
const CHECKS = 40; // every 3 seconds: two minutes

/** Pays one order online. Whether it is paid always comes from the server. */
export const Pay = () => {
  const { orderNumber } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [step, setStep] = useState("loading"); // loading, ready, opening, open, checking or slow
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState("");
  const alive = useRef(true);
  const opened = useRef(false);

  const show = useCallback((next) => {
    if (!alive.current) return true;
    setOrder(next);
    if (next.state === "paid") navigate(`/success/${next.orderNumber}`, { replace: true });
    return next.state !== "unpaid";
  }, [navigate]);

  // The bank can take a moment to pass the payment on.
  const waitForPayment = useCallback(async (first) => {
    setStep("checking");
    let next = first;
    for (let i = 0; i < CHECKS && alive.current; i += 1) {
      if (next && show(next)) return;
      await new Promise((resolve) => setTimeout(resolve, 3000));
      if (!alive.current) return;
      next = await paymentService.getStatus(orderNumber).then((r) => r.data.data).catch(() => null);
    }
    if (alive.current) setStep("slow");
  }, [orderNumber, show]);

  const pay = useCallback(async () => {
    setStep("opening");
    setError("");
    try {
      const [Razorpay, response] = await Promise.all([loadRazorpay(), paymentService.start(orderNumber)]);
      const next = response.data.data;
      if (show(next)) return;
      let finished = false;
      const payment = new Razorpay({
        ...next.checkout,
        theme: { color: "#b89047" },
        handler: async (result) => {
          finished = true;
          setStep("checking");
          const checked = await paymentService
            .confirm(orderNumber, { paymentId: result.razorpay_payment_id, signature: result.razorpay_signature })
            .then((r) => r.data.data).catch(() => null);
          if (alive.current) waitForPayment(checked);
        },
        modal: {
          confirm_close: true,
          ondismiss: async () => {
            if (finished || !alive.current) return;
            // They may have paid in their UPI app before closing the window.
            setStep("checking");
            const now = await paymentService.getStatus(orderNumber).then((r) => r.data.data).catch(() => null);
            if (!alive.current || (now && show(now))) return;
            if (now?.attempt === "authorized") {
              waitForPayment(now);
              return;
            }
            setError("The payment wasn't finished. You can try again.");
            setStep("ready");
          },
        },
      });
      payment.open();
      if (alive.current) setStep("open");
    } catch (err) {
      if (!alive.current) return;
      setError(messageOf(err));
      setStep("ready");
    }
  }, [orderNumber, show, waitForPayment]);

  useEffect(() => {
    alive.current = true;
    paymentService.getStatus(orderNumber)
      .then(({ data }) => {
        if (show(data.data)) return;
        if (data.data.attempt === "authorized") {
          waitForPayment(data.data);
          return;
        }
        setStep("ready");
        // Straight from the checkout: open the window without another click.
        if (location.state?.payNow && !opened.current) {
          opened.current = true;
          pay();
        }
      })
      .catch((err) => alive.current && setNotFound(messageOf(err)));
    return () => { alive.current = false; };
  }, [orderNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const orders = <Link to="/account?tab=orders" className="block text-center text-sm font-semibold underline text-stone-700 dark:text-stone-200 capitalize">Go to my orders</Link>;
  const frame = (content) => (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-6 space-y-5 text-sm text-stone-600 dark:text-stone-300">{content}</div>
    </div>
  );
  const title = (Icon, text, tone) => (
    <h1 className="flex items-center gap-2 font-serif text-xl font-bold text-stone-900 dark:text-stone-100"><Icon className={`w-5 h-5 shrink-0 ${tone}`} /> {text}</h1>
  );

  if (notFound) return frame(<>{title(AlertTriangle, "This order can't be shown", "text-amber-500")}<p role="alert">{notFound}</p>{orders}</>);
  if (!order || order.state === "paid") return frame(<p role="status" className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading your order…</p>);
  if (order.state === "cancelled") {
    return frame(
      <>
        {title(XCircle, "This order was cancelled", "text-red-500")}
        <p>{order.refunded ? "Your money is on its way back to you. Banks usually take 5 to 7 working days to show it." : `Order ${order.orderNumber} wasn't paid, so it won't be delivered. If any money was taken, it's sent back to you automatically.`}</p>
        <p>You can put the same items in your cart again with "Buy again" in your orders.</p>
        {orders}
      </>,
    );
  }
  if (step === "slow") {
    return frame(
      <>
        {title(CheckCircle2, "We're still waiting for your bank", "text-gold-700 dark:text-gold-400")}
        <p>This can take a few minutes. You don't have to stay on this page: we'll email you when the payment arrives. If it doesn't, the order is cancelled and any money taken is sent back.</p>
        <button type="button" onClick={() => waitForPayment(null)} className={mainButton}>Check again</button>
        {orders}
      </>,
    );
  }
  const waiting = { opening: "Opening the payment window…", open: "Finish the payment in the window", checking: "Checking your payment…" }[step];
  return frame(
    <>
      {title(CreditCard, `Pay ${rupees(order.amount)}`, "text-gold-700 dark:text-gold-400")}
      {order.isTest && <p className="p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900">Test payment: no real money is taken.</p>}
      <p>Order {order.orderNumber} is reserved for you until {time(order.payUntil)}. After that it's cancelled and the items go back on sale.</p>
      {error && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{error}</p>}
      <button type="button" onClick={pay} disabled={step !== "ready"} className={mainButton}>
        {waiting ? <><Loader2 className="w-4 h-4 animate-spin" /> {waiting}</> : error ? "Try again" : `Pay ${rupees(order.amount)} now`}
      </button>
      {step === "checking" && <p role="status">Please don't pay again and keep this page open for a moment.</p>}
      <p className="text-xs">UPI, cards, net banking and wallets. Razorpay handles the payment: we never see your card details.</p>
      {orders}
    </>,
  );
};
