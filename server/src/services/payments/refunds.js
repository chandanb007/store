const crypto = require("crypto");
const prisma = require("../../config/prisma.js");
const AppError = require("../../utils/appError.js");
const { createOrderStatusHistory } = require("../../helpers/OrderStatusHistoryHelper.js");
const { getKeys } = require("./paymentSettings.js");
const razorpay = require("./razorpay.js");

/*
 * Refunds sent through Razorpay. A PaymentRefund row is written first and
 * counted in Payment.refundedAmount, then sent:
 *   QUEUED -> PENDING (Razorpay has it) -> PROCESSED, or FAILED -> CLOSED (dealt with).
 * If the answer gets lost the row stays QUEUED and is sent again with the same
 * idempotency key, so the customer can't be paid twice.
 */
const rupees = (n) => `₹${n.toLocaleString("en-IN")}`;
const canRefundOnline = (payment) => Boolean(payment?.paymentMethod === "RAZORPAY" && payment.gatewayPaymentId && payment.paymentStatus === "SUCCESS");

/** Reserves the money to give back. Run inside a transaction; send it afterwards with send(). */
const queue = async (tx, payment, amount, { returnId = null } = {}) => {
  const refundedAmount = payment.refundedAmount + amount;
  if (!canRefundOnline(payment) || amount < 1 || refundedAmount > payment.amount) throw new AppError("This amount can't be refunded online.", 400);
  // Only if nothing was refunded since it was read.
  const { count } = await tx.payment.updateMany({
    where: { id: payment.id, paymentStatus: "SUCCESS", refundedAmount: payment.refundedAmount },
    data: { refundedAmount, ...(refundedAmount === payment.amount && { paymentStatus: "REFUNDED" }) },
  });
  if (count === 0) throw new AppError("This payment was just changed elsewhere. Reload and try again.", 409);
  return tx.paymentRefund.create({ data: { paymentId: payment.id, returnId, amount, idempotencyKey: `store-${crypto.randomUUID()}` } });
};

const fail = (id, error) =>
  prisma.$transaction(async (tx) => {
    const { count } = await tx.paymentRefund.updateMany({ where: { id, status: { in: ["QUEUED", "PENDING"] } }, data: { status: "FAILED", error: String(error).slice(0, 300) } });
    if (count === 0) return;
    const refund = await tx.paymentRefund.findUnique({ where: { id }, include: { payment: { include: { order: true } } } });
    await tx.payment.update({ where: { id: refund.paymentId }, data: { refundedAmount: { decrement: refund.amount }, paymentStatus: "SUCCESS" } });
    const { order } = refund.payment;
    await createOrderStatusHistory(tx, { orderId: order.id, status: order.status, remarks: `Refund of ${rupees(refund.amount)} failed: ${refund.error}` });
  });

/** Saves what Razorpay says about a refund. */
const record = async (id, entity) => {
  if (entity.status === "failed") return fail(id, "The bank didn't accept it.");
  const status = entity.status === "processed" ? "PROCESSED" : "PENDING";
  await prisma.paymentRefund.updateMany({
    where: { id, status: { in: status === "PROCESSED" ? ["QUEUED", "PENDING"] : ["QUEUED"] } },
    data: { status, gatewayRefundId: entity.id, error: null },
  });
};

const sending = new Set();
/** Sends a queued refund. Never throws: returns its status afterwards. */
const send = async (id) => {
  if (sending.has(id)) return "QUEUED";
  sending.add(id);
  try {
    const refund = await prisma.paymentRefund.findUnique({ where: { id }, include: { payment: { include: { order: { select: { orderNumber: true } } } } } });
    if (refund?.status !== "QUEUED") return refund?.status;
    const { payment } = refund;
    const keys = getKeys();
    if (!keys || keys.isTest !== payment.isTest) {
      await fail(id, payment.isTest ? "It was a test payment, and test mode is off now." : "It was a real payment, and the store is in test mode now.");
    } else {
      try {
        await record(id, await razorpay.createRefund(keys, { paymentId: payment.gatewayPaymentId, amount: refund.amount * 100, idempotencyKey: refund.idempotencyKey, orderNumber: payment.order.orderNumber }));
      } catch (error) {
        // Wrong keys are the store's problem to fix: keep it waiting.
        if (error.refused && error.status !== 401) await fail(id, error.message);
        else await prisma.paymentRefund.updateMany({ where: { id, status: "QUEUED" }, data: { error: error.message.slice(0, 300) } });
      }
    }
    return (await prisma.paymentRefund.findUnique({ where: { id } })).status;
  } catch (error) {
    console.error(`[payments] refund ${id}: ${error.message}`);
    return "QUEUED";
  } finally {
    sending.delete(id);
  }
};

/** Deals with a failed refund: "retry" sends it again, "paid" records that it was paid another way. */
const resolve = async (id, action) => {
  const next = await prisma.$transaction(async (tx) => {
    const { count } = await tx.paymentRefund.updateMany({ where: { id: Number(id), status: "FAILED" }, data: { status: "CLOSED" } });
    if (count === 0) throw new AppError("This refund was already dealt with. Reload the page.", 409);
    const refund = await tx.paymentRefund.findUnique({ where: { id: Number(id) }, include: { payment: { include: { order: true } } } });
    const { payment } = refund;
    if (action === "retry") return queue(tx, payment, refund.amount, { returnId: refund.returnId });
    const refundedAmount = payment.refundedAmount + refund.amount;
    if (refundedAmount > payment.amount) throw new AppError("That would be more than the customer paid.", 400);
    await tx.payment.update({ where: { id: payment.id }, data: { refundedAmount, ...(refundedAmount === payment.amount && { paymentStatus: "REFUNDED" }) } });
    await createOrderStatusHistory(tx, { orderId: payment.orderId, status: payment.order.status, remarks: `Refund of ${rupees(refund.amount)} paid outside Razorpay` });
    return null;
  });
  const status = next && (await send(next.id));
  if (status === "FAILED") throw new AppError((await prisma.paymentRefund.findUnique({ where: { id: next.id } })).error, 400);
};

const DAY = 86400000;
const lastAsked = new Map();
/** Sends what is still waiting and asks how sent refunds are doing (each once an hour). */
const sweep = async () => {
  const waiting = await prisma.paymentRefund.findMany({ where: { status: "QUEUED", createdAt: { lt: new Date(Date.now() - 30000) } }, select: { id: true }, take: 20 });
  for (const { id } of waiting) await send(id);
  const keys = getKeys();
  if (!keys) return;
  const sent = await prisma.paymentRefund.findMany({
    where: { status: "PENDING", createdAt: { gt: new Date(Date.now() - 30 * DAY) }, payment: { isTest: keys.isTest } }, select: { id: true, gatewayRefundId: true }, take: 200,
  });
  for (const { id, gatewayRefundId } of sent) {
    if (Date.now() - (lastAsked.get(id) ?? 0) < 3600000) continue;
    lastAsked.set(id, Date.now());
    try {
      await record(id, await razorpay.getRefund(keys, gatewayRefundId));
    } catch (error) {
      if (!error.refused) return; // Razorpay is away: try later
    }
  }
};

const countFailed = () => prisma.paymentRefund.count({ where: { status: "FAILED" } });

module.exports = { canRefundOnline, queue, send, record, resolve, sweep, countFailed };
