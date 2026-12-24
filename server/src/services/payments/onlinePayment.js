const crypto = require("crypto");
const prisma = require("../../config/prisma.js");
const AppError = require("../../utils/appError.js");
const { incrementInventory } = require("../../helpers/inventoryHelper.js");
const { createOrderStatusHistory } = require("../../helpers/OrderStatusHistoryHelper.js");
const { company } = require("../businessService.js");
const { getTheme } = require("../settingsService.js");
const notify = require("../notifications/notificationService.js");
const { getKeys, getWebhookSecret } = require("./paymentSettings.js");
const razorpay = require("./razorpay.js");
const refunds = require("./refunds.js");

/*
 * Paying an order online. The order is placed first (stock is held), then
 * paid. It counts as paid only when Razorpay itself says the money was
 * captured: asked after the customer pays, told by the webhook, and checked
 * every minute for customers who closed the page. Not paid in time: the order
 * is cancelled and stock and coupon are given back. Money that still arrives
 * for a cancelled order is refunded.
 */
const MINUTE = 60000;
const PAY_MINUTES = 30;
const MAX_UNPAID = 3; // per customer, as each holds stock
const METHODS = { upi: "UPI", card: "card", netbanking: "net banking", wallet: "wallet", emi: "EMI" };
const deadline = (order) => new Date(order.createdAt.getTime() + PAY_MINUTES * MINUTE);
const isUnpaid = (order) => order.payment?.paymentMethod === "RAZORPAY" && ["PENDING", "FAILED"].includes(order.payment.paymentStatus);

const findOrder = async (orderNumber, userId) => {
  const order = await prisma.order.findFirst({ where: { orderNumber: String(orderNumber), userId: Number(userId) }, include: { payment: true, user: { select: { email: true } } } });
  if (!order || order.payment?.paymentMethod !== "RAZORPAY") throw new AppError("Order not found.", 404);
  return order;
};

/** Refuses another online order while several wait to be paid. */
const checkUnpaid = async (tx, userId) => {
  const waiting = await tx.order.count({ where: { userId, status: "PENDING", payment: { paymentMethod: "RAZORPAY", paymentStatus: "PENDING" } } });
  if (waiting >= MAX_UNPAID) throw new AppError(`You have ${waiting} orders waiting for payment. Pay or cancel one of them first, under My Orders.`, 400);
};

// ---------- money arrived ----------

/** Records a captured payment. Safe to call many times and from several places at once. */
const settle = async (paymentRowId, entity) => {
  const result = await prisma.$transaction(async (tx) => {
    const before = await tx.payment.findUnique({ where: { id: paymentRowId } });
    if (entity.order_id !== before.gatewayOrderId || entity.currency !== "INR" || entity.amount !== before.amount * 100) {
      console.error(`[payments] payment ${entity.id} doesn't match order ${before.orderId}: not recorded`);
      return null;
    }
    const { count } = await tx.payment.updateMany({
      where: { id: paymentRowId, paymentStatus: { in: ["PENDING", "FAILED"] } },
      data: { paymentStatus: "SUCCESS", gatewayPaymentId: entity.id, remarks: METHODS[entity.method] ?? entity.method ?? null },
    });
    if (count === 0) return null; // already recorded
    const moved = await tx.order.updateMany({ where: { id: before.orderId, status: "PENDING" }, data: { status: "PAID" } });
    const order = await tx.order.findUnique({ where: { id: before.orderId }, include: { payment: true } });
    const how = `Paid online${order.payment.remarks ? ` by ${order.payment.remarks}` : ""}${order.payment.isTest ? " (test payment)" : ""}`;
    if (moved.count) {
      await createOrderStatusHistory(tx, { orderId: order.id, status: "PAID", remarks: how });
      return { paid: order.orderNumber };
    }
    if (order.status !== "CANCELLED") return null;
    // Too late: the order is cancelled and its stock is gone.
    await createOrderStatusHistory(tx, { orderId: order.id, status: order.status, remarks: `${how} after the order was cancelled. Refunding it.` });
    return { refund: (await refunds.queue(tx, order.payment, order.payment.amount)).id };
  });
  if (result?.paid) notify.orderPlaced(result.paid);
  if (result?.refund) await refunds.send(result.refund);
};

/**
 * Asks Razorpay about an unpaid order and records a captured payment.
 * Returns "captured", "authorized" (the bank agreed, capture follows), "failed" or "none".
 */
const refresh = async (payment) => {
  const keys = getKeys();
  if (!payment.gatewayOrderId || !keys || keys.isTest !== payment.isTest) return "none";
  let list;
  try {
    list = await razorpay.paymentsOf(keys, payment.gatewayOrderId);
  } catch (error) {
    // These keys belong to another account, which can't have been paid.
    if (error.refused && error.status !== 401) return "none";
    throw error;
  }
  const captured = list.find((p) => p.status === "captured");
  if (captured) {
    await settle(payment.id, captured);
    return "captured";
  }
  return list.some((p) => p.status === "authorized") ? "authorized" : list.some((p) => p.status === "failed") ? "failed" : "none";
};

// ---------- the customer ----------

const view = (order, extra = {}) => ({
  orderNumber: order.orderNumber, amount: order.payment.amount, isTest: order.payment.isTest, payUntil: deadline(order),
  state: !isUnpaid(order) ? (order.status === "CANCELLED" ? "cancelled" : "paid") : order.status === "PENDING" ? "unpaid" : "cancelled",
  refunded: order.payment.paymentStatus === "REFUNDED" || order.payment.refundedAmount > 0, ...extra,
});

const lastRefresh = new Map();
/** Where the payment stands. Asks Razorpay at most every 3 seconds per order. */
const status = async (orderNumber, userId, { force = false } = {}) => {
  let order = await findOrder(orderNumber, userId);
  let attempt = null;
  if (isUnpaid(order) && order.payment.gatewayOrderId && (force || Date.now() - (lastRefresh.get(order.id) ?? 0) > 3000)) {
    lastRefresh.set(order.id, Date.now());
    if (lastRefresh.size > 5000) lastRefresh.clear();
    try {
      attempt = await refresh(order.payment);
      order = await findOrder(orderNumber, userId);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      attempt = "unknown";
    }
  }
  return view(order, { attempt });
};

/** What the browser needs to open Razorpay's payment window. */
const start = async (orderNumber, userId) => {
  let order = await findOrder(orderNumber, userId);
  if (isUnpaid(order) && order.payment.gatewayOrderId) {
    await refresh(order.payment); // paid in another tab?
    order = await findOrder(orderNumber, userId);
  }
  if (view(order).state !== "unpaid") return view(order);
  if (new Date() > deadline(order)) throw new AppError("The time to pay for this order is over. It's being cancelled: please order again.", 400);
  const keys = getKeys();
  if (!keys) throw razorpay.unavailable("Online payment isn't available right now. Please try again later.");
  if (order.payment.gatewayOrderId && keys.isTest !== order.payment.isTest) throw new AppError("This order can't be paid any more. Please cancel it and order again.", 400);
  if (!order.payment.gatewayOrderId) {
    const made = await razorpay.createOrder(keys, { amount: order.payment.amount * 100, receipt: `${order.orderNumber}-${crypto.randomBytes(4).toString("hex")}`, orderNumber: order.orderNumber })
      .catch((error) => {
        console.error(`[payments] order ${order.orderNumber} couldn't be started: ${error.message}`);
        throw razorpay.unavailable("The payment couldn't be started. Please try again in a moment.");
      });
    // Two tabs at once: the first one's is used by both.
    await prisma.payment.updateMany({ where: { id: order.payment.id, gatewayOrderId: null }, data: { gatewayOrderId: made.id, isTest: keys.isTest } });
    order = await findOrder(orderNumber, userId);
  }
  const theme = (await getTheme().catch(() => null))?.theme;
  return view(order, {
    checkout: {
      key: keys.keyId, order_id: order.payment.gatewayOrderId, amount: order.payment.amount * 100, currency: "INR",
      name: theme?.logoText || company().name, description: `Order ${order.orderNumber}`,
      prefill: { name: order.fullName, email: order.user.email, contact: order.phone },
    },
  });
};

/** After the payment window says it worked. The signature proves it came from Razorpay; Razorpay is still asked. */
const confirm = async (orderNumber, userId, input) => {
  const order = await findOrder(orderNumber, userId);
  const keys = getKeys();
  const { paymentId, signature } = input ?? {};
  if (!keys || !order.payment.gatewayOrderId || typeof paymentId !== "string" || !razorpay.signedWith(keys.keySecret, `${order.payment.gatewayOrderId}|${paymentId}`, signature)) {
    throw new AppError("This payment couldn't be checked. If money was taken, it will show here in a few minutes or be sent back.", 400);
  }
  return status(orderNumber, userId, { force: true });
};

// ---------- cancelling ----------

/** Before cancelling: notice a payment that was just made. */
const refreshOrder = async (orderId) => {
  const order = await prisma.order.findUnique({ where: { id: Number(orderId) }, include: { payment: true } });
  if (order && isUnpaid(order)) await refresh(order.payment).catch(() => {}); // a late payment is refunded anyway
};

/** A cancelled order gave no discount, so its coupon can be used again. */
const releaseCoupon = async (tx, orderId) => {
  for (const usage of await tx.couponUsage.findMany({ where: { orderId } })) {
    await tx.couponUsage.delete({ where: { id: usage.id } });
    await tx.coupon.updateMany({ where: { id: usage.couponId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
  }
};

/** The coupon and payment side of cancelling an order, inside its transaction. Returns the refund to send, if any. */
const onCancel = async (tx, orderId) => {
  await releaseCoupon(tx, orderId);
  const payment = await tx.payment.findUnique({ where: { orderId } });
  if (payment?.paymentMethod !== "RAZORPAY") return null;
  if (refunds.canRefundOnline(payment)) return (await refunds.queue(tx, payment, payment.amount - payment.refundedAmount)).id;
  if (payment.paymentStatus === "PENDING") {
    await tx.payment.update({ where: { id: payment.id }, data: { paymentStatus: "FAILED" } });
  }
  return null;
};

const expire = async (orderId) => {
  const expired = await prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({ where: { id: orderId, status: "PENDING", payment: { paymentMethod: "RAZORPAY", paymentStatus: "PENDING" } }, data: { status: "CANCELLED" } });
    if (count === 0) return false;
    await incrementInventory(tx, orderId, await tx.orderItem.findMany({ where: { orderId } }));
    await onCancel(tx, orderId);
    await createOrderStatusHistory(tx, { orderId, status: "CANCELLED", remarks: `Not paid within ${PAY_MINUTES} minutes` });
    return true;
  });
  if (expired) notify.statusChanged(orderId, "CANCELLED", { unpaid: true });
};

// ---------- Razorpay calls us ----------

/** `body` is the untouched request body: the signature covers its exact bytes. */
const webhook = async (body, signature) => {
  const secret = getWebhookSecret();
  if (!secret || !Buffer.isBuffer(body) || !razorpay.signedWith(secret, body, signature)) throw new AppError("The signature doesn't match.", 400);
  let event;
  try {
    event = JSON.parse(body.toString("utf8"));
  } catch {
    throw new AppError("The request body isn't valid JSON.", 400);
  }
  const paid = event.payload?.payment?.entity;
  const refund = event.payload?.refund?.entity;
  if (["payment.captured", "order.paid"].includes(event.event) && paid?.order_id && paid.status === "captured") {
    const payment = await prisma.payment.findUnique({ where: { gatewayOrderId: String(paid.order_id) } });
    if (payment) await settle(payment.id, paid);
  } else if (["refund.processed", "refund.failed"].includes(event.event) && refund?.id) {
    const row = await prisma.paymentRefund.findUnique({ where: { gatewayRefundId: String(refund.id) } });
    if (row) await refunds.record(row.id, { id: refund.id, status: event.event === "refund.failed" ? "failed" : "processed" });
  }
};

// ---------- every minute ----------

const lateChecks = new Map();
const sweep = async () => {
  const now = Date.now();
  const include = { payment: true };
  const waiting = await prisma.order.findMany({
    where: { status: "PENDING", createdAt: { lt: new Date(now - 2 * MINUTE) }, payment: { paymentMethod: "RAZORPAY", paymentStatus: "PENDING" } }, include, orderBy: { id: "asc" }, take: 100,
  });
  for (const order of waiting) {
    const over = now - deadline(order).getTime();
    try {
      const state = await refresh(order.payment);
      // A payment on its way gets a little longer.
      if (state !== "captured" && over > (state === "authorized" ? 15 : 1) * MINUTE) await expire(order.id);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      break; // Razorpay is away: never cancel an order that may be paid
    }
  }
  // Money can still arrive for an order cancelled while the customer was paying.
  const cancelled = await prisma.order.findMany({
    where: { status: "CANCELLED", createdAt: { gt: new Date(now - 3 * 1440 * MINUTE) }, payment: { paymentMethod: "RAZORPAY", paymentStatus: "FAILED", gatewayOrderId: { not: null } } }, include, take: 200,
  });
  for (const order of cancelled) {
    const age = now - order.createdAt.getTime();
    if (now - (lateChecks.get(order.id) ?? 0) < (age < 120 * MINUTE ? 5 : 120) * MINUTE) continue;
    lateChecks.set(order.id, now);
    await refresh(order.payment).catch(() => {});
  }
  await refunds.sweep();
};

let running = false;
const runSweep = async () => {
  if (running) return;
  running = true;
  try {
    await sweep();
  } catch (error) {
    console.error(`[payments] check failed: ${error.message}`);
  } finally {
    running = false;
  }
};
const startSweeping = () => {
  runSweep();
  setInterval(runSweep, Number(process.env.PAYMENT_SWEEP_MS) || MINUTE).unref();
};

module.exports = { PAY_MINUTES, isUnpaid, checkUnpaid, start, confirm, status, refreshOrder, onCancel, webhook, startSweeping };
