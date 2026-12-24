import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, MapPin, Package, ShoppingBag, Truck } from "lucide-react";
import { useApp } from "../contexts/AppContext.jsx";
import { usePolicies } from "../helpers/usePolicies.js";
import { photo } from "../utils/photo.js";
import { InvoiceButton } from "../components/InvoiceButton.jsx";
import { optionLabel } from "../components/OptionPicker.jsx";
import { rupees } from "../components/Price.jsx";

const PAYMENT = { COD: "Cash on delivery", RAZORPAY: "Paid online" };
const ordersLink = "/account?tab=orders";

const Row = ({ label, children, className = "" }) => (
  <div className={`flex justify-between gap-4 ${className}`}><dt>{label}</dt><dd>{children}</dd></div>
);

const Success = () => {
  const { orderNumber } = useParams();
  const { getOrderData, setOrderNumber } = useApp();
  const { deliveryTime } = usePolicies();
  const [order, setOrder] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setOrder(null);
    setFailed(false);
    getOrderData(orderNumber).then((data) => {
      if (!current) return;
      if (data) setOrder(data);
      else setFailed(true);
    });
    return () => { current = false; };
  }, [orderNumber]);
  useEffect(() => () => setOrderNumber(""), []);

  if (failed) {
    return (
      <div className="page py-20 text-center space-y-4">
        <Package className="w-12 h-12 mx-auto text-stone-400" />
        <h1 className="page-title">We couldn't show this order</h1>
        <p className="text-sm text-stone-600 dark:text-stone-400">Your orders are listed in your account.</p>
        <Link to={ordersLink} className="btn-primary">View my orders</Link>
      </div>
    );
  }
  if (!order) {
    return <p role="status" className="page py-24 text-center text-sm text-stone-600 dark:text-stone-400">Loading your order…</p>;
  }

  const method = order.payment?.paymentMethod;
  return (
    <div className="page !max-w-5xl py-8 sm:py-12 space-y-6">
      <header className="text-center space-y-3">
        <CheckCircle2 className="w-14 h-14 mx-auto text-emerald-600 dark:text-emerald-400" />
        <h1 className="page-title">Thank you, your order is placed</h1>
        <p className="text-sm sm:text-base text-stone-600 dark:text-stone-300">
          Order <strong className="text-stone-900 dark:text-white">{order.orderNumber}</strong>, placed on{" "}
          {new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link to={`/tracking/${order.orderNumber}`} className="btn-primary"><Truck className="w-4 h-4" /> Track order</Link>
          <InvoiceButton order={order} className="btn-outline" />
          <Link to={ordersLink} className="btn-outline">View my orders</Link>
        </div>
      </header>

      <div className="grid lg:grid-cols-[1fr_20rem] gap-6 items-start">
        <section className="card min-w-0">
          <h2 className="p-5 font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-200 dark:border-stone-800">Items</h2>
          <ul className="divide-y divide-stone-200 dark:divide-stone-800">
            {order.items?.map((item) => {
              const image = item.variant?.productMedia?.[0]?.media?.url;
              return (
                <li key={item.id} className="flex items-center gap-4 p-4 sm:p-5">
                  <div className="w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-stone-100 dark:bg-stone-800 flex items-center justify-center">
                    {image ? <img src={photo(image, 240)} alt="" className="w-full h-full object-cover" /> : <ShoppingBag className="w-6 h-6 text-stone-400" />}
                  </div>
                  <div className="flex-1 min-w-0 text-sm text-stone-600 dark:text-stone-400">
                    <h3 className="font-semibold text-stone-900 dark:text-stone-100 break-words capitalize">{item.productTitle}</h3>
                    <p>{item.variant ? optionLabel(item.variant) : item.variantSku}</p>
                    <p className="tabular-nums">{item.qty} × {rupees(item.unitPrice)}</p>
                  </div>
                  <p className="text-sm font-bold tabular-nums text-stone-900 dark:text-white">{rupees(item.unitPrice * item.qty)}</p>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="space-y-6">
          <section className="card p-5 space-y-4 text-sm">
            <h2 className="font-semibold text-stone-900 dark:text-stone-100">Order summary</h2>
            <dl className="space-y-3 tabular-nums text-stone-600 dark:text-stone-300">
              <Row label="Subtotal">{rupees(order.subtotal)}</Row>
              {order.discount > 0 && <Row label={`Coupon ${order.couponCode ?? ""}`} className="font-medium text-emerald-700 dark:text-emerald-400">−{rupees(order.discount)}</Row>}
              <Row label="Delivery">{order.shippingCharge ? rupees(order.shippingCharge) : "Free"}</Row>
              <Row label="Total" className="items-baseline pt-3 border-t border-stone-200 dark:border-stone-800 text-lg font-bold text-stone-900 dark:text-white">{rupees(order.grandTotal)}</Row>
              <Row label="Payment">{PAYMENT[method] ?? method}</Row>
            </dl>
            {method === "COD" && (
              <p className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300">Please keep {rupees(order.grandTotal)} ready for the delivery.</p>
            )}
          </section>

          <section className="card p-5 space-y-2 text-sm text-stone-600 dark:text-stone-300">
            <h2 className="flex items-center gap-2 font-semibold text-stone-900 dark:text-stone-100"><MapPin className="w-4 h-4" /> Delivery</h2>
            <p>Expected in {order.estimatedDelivery ?? deliveryTime ?? "3–5 business days"}</p>
            <address className="not-italic break-words">
              <span className="font-medium text-stone-900 dark:text-stone-100">{order.fullName}</span><br />
              {[order.addressLine1, order.addressLine2].filter(Boolean).join(", ")}<br />
              {[order.city, order.state].filter(Boolean).join(", ")} {order.postalCode}
              {order.phone && <><br />Phone {order.phone}</>}
            </address>
          </section>
        </div>
      </div>

      <p className="text-center text-sm text-stone-600 dark:text-stone-400">
        Need help with your order? <Link to="/policies/contact" className="text-link">Contact us</Link>
      </p>
    </div>
  );
};

export default Success;
