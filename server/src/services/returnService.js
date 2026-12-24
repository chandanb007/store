const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");
const { can } = require("../helpers/permissions.js");
const { returnNumber, itemAmounts } = require("../helpers/returnHelper.js");
const { buildMediaUrl } = require("../helpers/urlHelper.js");
const { pageNumber, pageSizeNumber } = require("../helpers/queryNumbers.js");
const { returnRules } = require("./policies/policyService.js");
const { company } = require("./businessService.js");
const { issueInvoice, creditNoteNumber } = require("../helpers/invoiceNumbers.js");
const { preparePhotos, storePhotos, removePhotos, readPhoto } = require("./returnPhotos.js");
const notify = require("./notifications/notificationService.js");
const onlineRefunds = require("./payments/refunds.js");

/*
 * Returns: REQUESTED -> APPROVED -> RECEIVED (stock back) -> REFUNDED.
 * The store can also say no (REJECTED) or refund without getting the item
 * back, and the customer can take the request back (CANCELLED).
 * Every step first claims the request with its current status, so a double
 * click or two people at once can't put stock back or refund twice.
 */
const OPEN = ["REQUESTED", "APPROVED", "RECEIVED"];
const TAKES_PLACE = [...OPEN, "REFUNDED"]; // these items can't be returned again
const REASONS = { CHANGED_MIND: "Changed my mind", DAMAGED: "Arrived damaged", FAULTY: "Doesn't work", WRONG_ITEM: "Not what I ordered" };
const REFUND_METHODS = { UPI: "UPI", BANK: "Bank transfer", CASH: "Cash", OTHER: "Another way" };
// Sent by the store itself, only for orders paid online.
const ONLINE = "RAZORPAY";
const methodLabel = (key) => (key === ONLINE ? "online payment, the way you paid" : REFUND_METHODS[key] ?? null);
const MAX_REQUESTS = 10; // for one order, cancelled ones included
const storesFault = (reason) => reason !== "CHANGED_MIND";

// ---------- until when ----------

const INDIA = 5.5 * 3600000;
const DAY = 86400000;
/** The end of the last day, in Indian time. */
const lastMoment = (deliveredAt, days) => new Date((Math.floor((deliveredAt.getTime() + INDIA) / DAY) + days + 1) * DAY - INDIA - 1);

const RETURN_INCLUDE = { items: { orderBy: { id: "asc" } } };
/** What an order must be loaded with for returnInfo(). */
const ORDER_INCLUDE = {
  returns: { include: RETURN_INCLUDE, orderBy: { id: "desc" } },
  orderStatusHistory: { where: { status: "DELIVERED" }, orderBy: { id: "asc" }, take: 1, select: { createdAt: true } },
};
const returnable = (order) => {
  const used = new Map();
  for (const request of order.returns) {
    if (!TAKES_PLACE.includes(request.status)) continue;
    for (const item of request.items) used.set(item.orderItemId, (used.get(item.orderItemId) ?? 0) + item.qty);
  }
  return Object.fromEntries(order.items.map((item) => [item.id, Math.max(item.qty - (used.get(item.id) ?? 0), 0)]));
};

/** Whether the customer can ask for a return now: { reasons, until, left } or null. */
const returnInfo = (order, rules, now = new Date()) => {
  if (order.status !== "DELIVERED") return null;
  if (order.returns.some((r) => OPEN.includes(r.status)) || order.returns.length >= MAX_REQUESTS) return null;
  const left = returnable(order);
  if (!Object.values(left).some(Boolean)) return null;
  const deliveredAt = order.orderStatusHistory[0]?.createdAt ?? order.createdAt;
  // A fault can be reported for as long as anything can be returned.
  const faultUntil = lastMoment(deliveredAt, Math.max(rules.damageDays, rules.returnDays));
  const mindUntil = rules.returnDays > 0 ? lastMoment(deliveredAt, rules.returnDays) : null;
  if (now > faultUntil) return null;
  return {
    left, until: faultUntil,
    reasons: Object.keys(REASONS).filter((r) => storesFault(r) || (mindUntil && now <= mindUntil)).map((key) => ({ key, label: REASONS[key], needsPhoto: storesFault(key) })),
  };
};

/** A return as its customer sees it. */
const forCustomer = (request) => ({
  id: request.id, number: returnNumber(request.id), status: request.status, reason: REASONS[request.reason], storeNote: request.storeNote,
  refundAmount: request.refundAmount, refundMethod: methodLabel(request.refundMethod), refundReference: request.refundReference,
  hasCreditNote: Boolean(request.creditNoteNumber), createdAt: request.createdAt, closedAt: request.closedAt,
  // Where to send it, once the store has said yes.
  sendTo: request.status === "APPROVED" ? [company().name, company().addressLine].filter(Boolean).join(", ") : null,
  items: request.items.map(({ orderItemId, qty }) => ({ orderItemId, qty })),
});

/** Adds `returns` and `returnInfo` to a customer's orders (loaded with ORDER_INCLUDE). */
const addToOrders = async (orders) => {
  const rules = await returnRules();
  return orders.map(({ orderStatusHistory, ...order }) => ({
    ...order, returnInfo: returnInfo({ ...order, orderStatusHistory }, rules), returns: order.returns.map(forCustomer),
  }));
};

// ---------- the money ----------

const refundLimit = (order) => (order.payment?.paymentStatus === "SUCCESS" ? Math.max(order.payment.amount - order.payment.refundedAmount, 0) : 0);
const suggestRefund = (order, request) => {
  const items = Math.round(itemAmounts(order, request.items).reduce((a, b) => a + b, 0) / 100);
  // The delivery charge is given back once, when the store was at fault.
  const already = order.returns.some((r) => r.id !== request.id && r.status === "REFUNDED" && storesFault(r.reason));
  const delivery = storesFault(request.reason) && !already ? order.shippingCharge : 0;
  return { items, delivery, total: Math.min(items + delivery, refundLimit(order)) };
};

// ---------- the customer ----------

const readItems = (list) => {
  const items = Array.isArray(list) ? list : [];
  const seen = new Set();
  for (const item of items) {
    if (!item || !Number.isInteger(item.orderItemId) || !Number.isInteger(item.qty) || item.qty < 1 || seen.has(item.orderItemId)) {
      throw new AppError("The items to return couldn't be read. Please try again.", 400);
    }
    seen.add(item.orderItemId);
  }
  if (!items.length) throw new AppError("Choose what you'd like to return.", 400);
  return items.map(({ orderItemId, qty }) => ({ orderItemId, qty }));
};
const readText = (value, max, label) => {
  if (value !== undefined && value !== null && typeof value !== "string") throw new AppError(`${label} couldn't be read.`, 400);
  const text = value?.trim() ?? "";
  if (text.length > max) throw new AppError(`${label} can have up to ${max} characters.`, 400);
  return text || null;
};

const createReturn = async (orderId, userId, input, files) => {
  const items = readItems(input?.items);
  if (!Object.hasOwn(REASONS, input.reason ?? "")) throw new AppError("Choose why you're returning it.", 400);
  const note = readText(input.note, 1000, "Your message");
  const upiId = readText(input.upiId, 100, "The UPI ID");
  if (upiId && !/^[\w.-]{2,}@[a-z][a-z0-9.-]+$/i.test(upiId)) throw new AppError("This isn't a UPI ID. It looks like name@bank.", 400);
  if (storesFault(input.reason) && !files?.length) throw new AppError("Add at least one photo that shows the problem.", 400);
  const buffers = await preparePhotos(files);
  const rules = await returnRules();
  let names = [];
  try {
    const created = await prisma.$transaction(async (tx) => {
      const own = { id: Number(orderId), userId: Number(userId) };
      if (!(await tx.order.findFirst({ where: own, select: { id: true } }))) throw new AppError("Order not found.", 404);
      // Written first: it takes the database's write lock, so two requests sent
      // together are checked one after the other. Any refusal below undoes it.
      const request = await tx.returnRequest.create({ data: { orderId: own.id, reason: input.reason, note, upiId } });
      const order = await tx.order.findFirst({ where: own, include: { items: true, ...ORDER_INCLUDE } });
      order.returns = order.returns.filter((r) => r.id !== request.id);
      if (order.status !== "DELIVERED") throw new AppError("You can return an order once it has been delivered.", 400);
      if (order.returns.some((r) => OPEN.includes(r.status))) throw new AppError("You already have a return open for this order.", 409);
      const info = returnInfo(order, rules);
      if (!info) throw new AppError("This order can't be returned any more. Please contact us if something is wrong with it.", 400);
      if (!info.reasons.some((r) => r.key === input.reason)) throw new AppError("The time to return this because you changed your mind is over.", 400);
      for (const item of items) {
        const left = info.left[item.orderItemId];
        if (left === undefined) throw new AppError("One of these items isn't in this order.", 400);
        if (item.qty > left) throw new AppError(left ? `You can return up to ${left} of this item.` : "This item has already been returned.", 400);
      }
      names = await storePhotos(buffers);
      return tx.returnRequest.update({
        where: { id: request.id },
        data: { photos: names.join(","), items: { create: items } },
        include: RETURN_INCLUDE,
      });
    });
    notify.returnChanged(created.id, "RETURN_REQUESTED");
    return forCustomer(created);
  } catch (error) {
    await removePhotos(names);
    throw error;
  }
};

const claim = async (tx, id, from, data) => {
  const { count } = await tx.returnRequest.updateMany({ where: { id, status: { in: from } }, data });
  if (count === 0) throw new AppError("This return has just been changed. Reload the page to see where it is now.", 409);
};

const cancelReturn = async (id, userId) => {
  const request = await prisma.returnRequest.findFirst({ where: { id: Number(id), order: { userId: Number(userId) } } });
  if (!request) throw new AppError("Return not found.", 404);
  if (!["REQUESTED", "APPROVED"].includes(request.status)) throw new AppError("This return can't be cancelled any more.", 400);
  await claim(prisma, request.id, ["REQUESTED", "APPROVED"], { status: "CANCELLED", closedAt: new Date(), upiId: null, photos: "" });
  await removePhotos(photosOf(request));
};

// ---------- the store ----------

const photosOf = (request) => request.photos.split(",").filter(Boolean);
const ADMIN_INCLUDE = {
  ...RETURN_INCLUDE,
  order: {
    include: {
      user: { select: { id: true, email: true } },
      payment: true,
      returns: { include: RETURN_INCLUDE },
      orderStatusHistory: ORDER_INCLUDE.orderStatusHistory,
      items: {
        orderBy: { id: "asc" },
        include: { variant: { select: { deletedAt: true, variantValues: { select: { value: { select: { value: true } } } }, productMedia: { select: { media: { select: { storageKey: true } } }, take: 1 } } } },
      },
    },
  },
};
const forStore = (request, rules) => {
  const { order, items, photos, ...rest } = request;
  const deliveredAt = order.orderStatusHistory[0]?.createdAt ?? order.createdAt;
  const amounts = itemAmounts(order, items);
  return {
    ...rest, number: returnNumber(request.id), reasonLabel: REASONS[request.reason], refundMethodLabel: request.refundMethod === ONLINE ? "Razorpay" : methodLabel(request.refundMethod), canRefundOnline: onlineRefunds.canRefundOnline(order.payment),
    storesFault: storesFault(request.reason), photos: photosOf(request).length, deliveredAt,
    reportedLate: storesFault(request.reason) && request.createdAt > lastMoment(deliveredAt, rules.damageDays),
    suggested: suggestRefund(order, request), refundLimit: refundLimit(order), paid: order.payment?.paymentStatus === "SUCCESS",
    order: { id: order.id, orderNumber: order.orderNumber, fullName: order.fullName, phone: order.phone, email: order.user.email, userId: order.user.id, grandTotal: order.grandTotal },
    items: items.map((item, i) => {
      const line = order.items.find((l) => l.id === item.orderItemId);
      return {
        id: item.id, qty: item.qty, restockedQty: item.restockedQty, ordered: line.qty, title: line.productTitle, sku: line.variantSku, amount: amounts[i] / 100,
        options: (line.variant?.variantValues ?? []).map((v) => v.value.value).join(" / "),
        image: buildMediaUrl(line.variant?.productMedia[0]?.media?.storageKey), canRestock: Boolean(line.variantId),
      };
    }),
  };
};

const TABS = { open: { in: OPEN }, new: "REQUESTED", waiting: "APPROVED", torefund: "RECEIVED", closed: { notIn: OPEN } };
const listReturns = async (query = {}) => {
  const page = pageNumber(query.page);
  const pageSize = pageSizeNumber(query.pageSize, 10);
  const tab = Object.hasOwn(TABS, query.tab ?? "") ? query.tab : "open";
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  const asId = /^RET0*(\d{1,9})$/i.exec(search)?.[1];
  const orderId = Number(query.orderId);
  const where = {
    ...(Number.isInteger(orderId) && orderId > 0 ? { orderId } : { status: TABS[tab] }),
    ...(asId ? { id: Number(asId) } : search && { order: { OR: [{ orderNumber: { contains: search } }, { fullName: { contains: search } }] } }),
  };
  const [total, rows, groups, rules] = await Promise.all([
    prisma.returnRequest.count({ where }),
    // Open ones oldest first: they have waited longest.
    prisma.returnRequest.findMany({ where, include: ADMIN_INCLUDE, orderBy: { id: tab === "closed" || where.orderId ? "desc" : "asc" }, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.returnRequest.groupBy({ by: ["status"], _count: true }),
    returnRules(),
  ]);
  const count = (statuses) => groups.filter((g) => statuses.includes(g.status)).reduce((n, g) => n + g._count, 0);
  return {
    returns: rows.map((row) => forStore(row, rules)),
    counts: { open: count(OPEN), new: count(["REQUESTED"]), waiting: count(["APPROVED"]), torefund: count(["RECEIVED"]), closed: count(["REJECTED", "REFUNDED", "CANCELLED"]) },
    refundMethods: REFUND_METHODS,
    pagination: { page, pageSize, total, totalPages: Math.max(Math.ceil(total / pageSize), 1) },
  };
};
/** Returns that need the store to do something: answer, or refund. */
const countWaiting = () => prisma.returnRequest.count({ where: { status: { in: ["REQUESTED", "RECEIVED"] } } });

const loadForStore = async (id, db = prisma) => {
  const request = await db.returnRequest.findUnique({ where: { id: Number(id) }, include: ADMIN_INCLUDE });
  if (!request) throw new AppError("Return not found.", 404);
  return request;
};
const staffName = async (user) => {
  const row = await prisma.user.findUnique({ where: { id: Number(user.userId) }, select: { firstName: true, lastName: true } });
  return [row?.firstName, row?.lastName].filter(Boolean).join(" ") || null;
};
const shown = async (id) => forStore(await loadForStore(id), await returnRules());
const mustBe = (request, statuses, text) => {
  if (!statuses.includes(request.status)) throw new AppError(text, 409);
};

const approve = async (id, user, input) => {
  const request = await loadForStore(id);
  mustBe(request, ["REQUESTED"], "This return has already been answered.");
  // Until then the address is a sample one, and parcels would go there.
  if (!company().saved) throw new AppError("The customer needs an address to send the items to. The owner has to save it first, under Invoices & GST.", 400);
  const storeNote = readText(input?.note, 1000, "The message");
  await claim(prisma, request.id, ["REQUESTED"], { status: "APPROVED", storeNote, decidedAt: new Date(), handledBy: await staffName(user) });
  notify.returnChanged(request.id, "RETURN_APPROVED");
  return shown(id);
};

const reject = async (id, user, input) => {
  const request = await loadForStore(id);
  mustBe(request, ["REQUESTED", "APPROVED", "RECEIVED"], "This return is already closed.");
  const storeNote = readText(input?.note, 1000, "The reason");
  if (!storeNote) throw new AppError("Tell the customer why.", 400);
  // Stock put back on arrival would have to leave again with the parcel.
  if (request.items.some((item) => item.restockedQty)) throw new AppError("These items are already back in stock, so this return can only be refunded.", 409);
  const now = new Date();
  await claim(prisma, request.id, [request.status], { status: "REJECTED", storeNote, decidedAt: now, closedAt: now, upiId: null, handledBy: await staffName(user) });
  notify.returnChanged(request.id, "RETURN_REJECTED");
  return shown(id);
};

/** The parcel is back. `restock` says how many of each return item can be sold again. */
const receive = async (id, user, input) => {
  const restock = input?.restock ?? {};
  if (typeof restock !== "object" || Array.isArray(restock)) throw new AppError("The quantities couldn't be read.", 400);
  const handledBy = await staffName(user);
  await prisma.$transaction(async (tx) => {
    await claim(tx, Number(id), ["APPROVED"], { status: "RECEIVED", receivedAt: new Date(), handledBy });
    const request = await loadForStore(id, tx);
    for (const item of request.items) {
      const qty = restock[item.id] ?? 0;
      if (!Number.isInteger(qty) || qty < 0 || qty > item.qty) throw new AppError(`Put between 0 and ${item.qty} back in stock.`, 400);
      if (qty === 0) continue;
      const line = request.order.items.find((l) => l.id === item.orderItemId);
      if (!line.variantId) throw new AppError(`${line.variantSku} no longer exists, so it can't go back in stock.`, 400);
      await tx.productVariant.update({ where: { id: line.variantId }, data: { qty: { increment: qty } } });
      await tx.inventoryTransaction.create({
        data: { productId: line.productId, variantId: line.variantId, orderId: request.orderId, qty, type: "RETURN", notes: `Return ${returnNumber(request.id)}` },
      });
      await tx.returnItem.update({ where: { id: item.id }, data: { restockedQty: qty } });
    }
  });
  return shown(id);
};

/** Records a refund the store has paid, or sends it through Razorpay (method RAZORPAY). */
const refund = async (id, user, input) => {
  const amount = input?.amount;
  if (!Number.isInteger(amount) || amount < 1) throw new AppError("Enter the amount you paid back, in whole rupees.", 400);
  const online = input.method === ONLINE;
  if (!online && !Object.hasOwn(REFUND_METHODS, input.method ?? "")) throw new AppError("Choose how you paid it back.", 400);
  const refundReference = online ? null : readText(input.reference, 100, "The payment reference");
  const handledBy = await staffName(user);
  let sent = null;
  const before = await prisma.returnRequest.findUnique({ where: { id: Number(id) }, select: { status: true, upiId: true } });
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await claim(tx, Number(id), ["APPROVED", "RECEIVED"], { status: "REFUNDED", refundAmount: amount, refundMethod: input.method, refundReference, closedAt: now, upiId: null, handledBy });
    const { order } = await loadForStore(id, tx);
    if (order.payment?.paymentStatus !== "SUCCESS") throw new AppError("This order isn't marked as paid, so there is nothing to refund.", 400);
    const limit = refundLimit(order);
    if (amount > limit) throw new AppError(`You can refund up to ₹${limit.toLocaleString("en-IN")} for this order.`, 400);
    if (online) {
      if (!onlineRefunds.canRefundOnline(order.payment)) throw new AppError("This order wasn't paid online, so choose another way.", 400);
      sent = await onlineRefunds.queue(tx, order.payment, amount, { returnId: Number(id) });
    } else {
      const refundedAmount = order.payment.refundedAmount + amount;
      await tx.payment.update({
        where: { id: order.payment.id },
        data: { refundedAmount, ...(refundedAmount >= order.payment.amount && { paymentStatus: "REFUNDED" }) },
      });
    }
    if (order.sellerGstin && !order.invoiceNumber) await issueInvoice(tx, order, now); // the credit note refers to it
    if (order.sellerGstin) await tx.returnRequest.update({ where: { id: Number(id) }, data: { creditNoteNumber: await creditNoteNumber(tx, now) } });
  });
  if (sent && (await onlineRefunds.send(sent.id)) === "FAILED") {
    // Razorpay refused it, so nothing was paid: back to where it was.
    const { error } = await prisma.paymentRefund.update({ where: { id: sent.id }, data: { status: "CLOSED" } });
    await prisma.returnRequest.update({
      where: { id: Number(id) },
      data: { status: before.status, upiId: before.upiId, refundAmount: null, refundMethod: null, closedAt: null, creditNoteNumber: null },
    });
    throw new AppError(`The refund wasn't sent. ${error}`, 400);
  }
  notify.returnChanged(Number(id), "RETURN_REFUNDED");
  return shown(id);
};

/** One photo, for its customer or the orders team. */
const getPhoto = async (id, index, user) => {
  const request = await prisma.returnRequest.findFirst({
    where: { id: Number(id), ...(can(user, "orders") ? {} : { order: { userId: Number(user.userId) } }) },
    select: { photos: true },
  });
  const name = request && photosOf(request)[Number(index)];
  if (!name) throw new AppError("Photo not found.", 404);
  return readPhoto(name);
};

module.exports = { ORDER_INCLUDE, addToOrders, createReturn, cancelReturn, listReturns, countWaiting, approve, reject, receive, refund, getPhoto };
