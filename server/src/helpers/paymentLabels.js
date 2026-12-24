/** How a payment method is called in emails, SMS and on invoices. */
const PAYMENT_LABELS = { COD: "Cash on delivery", RAZORPAY: "Online payment" };
const paymentLabel = (payment) => PAYMENT_LABELS[payment?.paymentMethod] ?? payment?.paymentMethod ?? "";

module.exports = { paymentLabel };
