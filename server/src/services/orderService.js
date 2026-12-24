const prisma = require("../config/prisma.js");
const { incrementInventory } = require("../helpers/inventoryHelper.js");
const {
  createOrderStatusHistory,
} = require("../helpers/OrderStatusHistoryHelper");
const { buildMediaUrl } = require("../helpers/urlHelper.js");
const { pageNumber, pageSizeNumber, filterNumber } = require("../helpers/queryNumbers.js");


const AppError = require("../utils/appError.js");
const { can } = require("../helpers/permissions");
const returnService = require("./returnService.js");
const { taxOfProducts } = require("./businessService.js");
const { issueInvoice } = require("../helpers/invoiceNumbers.js");
const notify = require("./notifications/notificationService.js");
const online = require("./payments/onlinePayment.js");
const refunds = require("./payments/refunds.js");

// Orders are created by checkoutService.placeOrder.
// A user's own orders, newest first, with a picture and options per item.
const getUserOrders = async (userId) => {
  const orders = await prisma.order.findMany({
    where: { userId: Number(userId) },
    include: {
      items: {
        include: {
          variant: {
            select: {
              variantValues: { select: { value: { select: { value: true } } } },
              productMedia: { select: { media: { select: { storageKey: true } } }, take: 1 },
            },
          },
        },
      },
      payment: { select: { paymentMethod: true, paymentStatus: true, refundedAmount: true } },
      ...returnService.ORDER_INCLUDE,
    },
    orderBy: { createdAt: "desc" },
  });
  return (await returnService.addToOrders(orders)).map((order) => ({
    ...order,
    items: order.items.map(({ variant, ...item }) => ({
      ...item,
      options: (variant?.variantValues ?? []).map((v) => v.value.value).join(" / "),
      image: buildMediaUrl(variant?.productMedia[0]?.media?.storageKey),
    })),
  }));
};
// Customer-safe user fields: never send the password hash.
const ORDER_USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  mobile: true,
  role: true,
  photo: true,
};
// Everything the order editor shows.
const ORDER_DETAIL_INCLUDE = {
  items: {
    include: {
      variant: {
        include: {
          variantValues: {
            include: {
              value: { include: { variantType: true } },
            },
          },
          productMedia: {
            include: {
              media: { select: { id: true, storageKey: true, url: true } },
            },
          },
          product: { select: { id: true, title: true, slug: true } },
        },
      },
    },
    orderBy: { id: "asc" },
  },
  user: { select: ORDER_USER_SELECT },
  payment: { include: { refunds: { where: { status: { not: "CLOSED" } }, orderBy: { id: "asc" }, select: { id: true, amount: true, status: true, error: true, createdAt: true } } } },
  orderStatusHistory: { orderBy: { createdAt: "asc" } },
};

// Pass the user for customer requests: customers only get their own orders.
const getOrderById = async (orderId, user) => {
  const where = { id: Number(orderId) };
  if (user && !can(user, "orders")) {
    where.userId = Number(user.userId);
  }
  const order = await prisma.order.findFirst({
    where,
    include: ORDER_DETAIL_INCLUDE,
  });
  if (!order) {
    throw new AppError("Order not found.", 404);
  }
  return {
    ...order,
    user: order.user && { ...order.user, photo: buildMediaUrl(order.user.photo) },
    items: order.items.map((item) => ({
      ...item,
      variant: item.variant
        ? {
            ...item.variant,
            productMedia: item.variant.productMedia.map((productMedia) => ({
              ...productMedia,
              media: productMedia.media
                ? {
                    ...productMedia.media,
                    url: buildMediaUrl(productMedia.media.storageKey),
                  }
                : null,
            })),
          }
        : null,
    })),
  };
};
const getOrderByOrderNumber = async (orderNumber,user) => {
  const where = {
    orderNumber : orderNumber,
  }
  if (!can(user, "orders")) {
    where.userId = user.userId;
  }
  const order = await prisma.order.findUnique({
   where,
    include: {
      items: {
        include: {
          variant: {
            include: {
              productMedia: {
                include: {
                  media: {
                    select: {
                      id: true,
                      storageKey: true,
                      url: true,
                    },
                  },
                },
              },
              product: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                },
              },
            },
          },
        },
      },

      payment: {
        select: {
          paymentMethod: true,
          paymentStatus: true,
        },
      },
    },
  });

  if (!order) {
    throw new AppError(
        "The order number is invalid or you do not have permission to access this order.",
        400,
      );
  }

  return {
    ...order,

    items: order.items.map((item) => ({
      ...item,

      variant: item.variant
        ? {
            ...item.variant,

            productMedia: item.variant.productMedia.map((productMedia) => ({
              ...productMedia,

              media: productMedia.media
                ? {
                    ...productMedia.media,

                    url: buildMediaUrl(
                      productMedia.media.storageKey
                    ),
                  }
                : null,
            })),
          }
        : null,
    })),
  };
};

const ORDER_STATUSES = ["PENDING", "PAID", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"];
const PAYMENT_STATUSES = ["PENDING", "SUCCESS", "FAILED", "REFUNDED"];
// Orders move forward through these steps; they can't go back.
const STATUS_STEP = { PENDING: 0, PAID: 1, PROCESSING: 2, SHIPPED: 3, DELIVERED: 4 };
// Items, discount and shipping can change only before the order ships.
const EDITABLE_STATUSES = ["PENDING", "PAID", "PROCESSING"];

const getAllOrders = async (query) => {
  const page = pageNumber(query.page);
  // The list sends pageSize; older callers send limit.
  const pageSize = pageSizeNumber(query.pageSize ?? query.limit, 10);
  const skip = (page - 1) * pageSize;

  const where = {};

  if (query.status) {
    if (!ORDER_STATUSES.includes(query.status)) {
      throw new AppError("Unknown order status.", 400);
    }
    where.status = query.status;
  }
  if (query.orderNumber?.trim()) {
    where.orderNumber = { contains: query.orderNumber.trim() };
  }
  if (query.customer?.trim()) {
    where.fullName = { contains: query.customer.trim() };
  }
  if (query.paymentStatus || query.paymentMethod) {
    where.payment = {};
    if (query.paymentStatus === "REFUND_FAILED") {
      where.payment.refunds = { some: { status: "FAILED" } };
    } else if (query.paymentStatus) {
      if (!PAYMENT_STATUSES.includes(query.paymentStatus)) {
        throw new AppError("Unknown payment status.", 400);
      }
      where.payment.paymentStatus = query.paymentStatus;
    }
    if (query.paymentMethod === "COD") {
      where.payment.paymentMethod = "COD";
    } else if (query.paymentMethod === "OTHER") {
      where.payment.paymentMethod = { not: "COD" };
    }
  }
  // Order total range
  const minTotal = filterNumber(query.minPrice);
  const maxTotal = filterNumber(query.maxPrice);
  if (minTotal !== null) {
    where.grandTotal = { ...(where.grandTotal ?? {}), gte: minTotal };
  }
  if (maxTotal !== null) {
    where.grandTotal = { ...(where.grandTotal ?? {}), lte: maxTotal };
  }
  // Dates: a single day, or a from/to range (to is inclusive)
  if (query.date) {
    const start = new Date(query.date);
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      where.createdAt = { gte: start, lt: end };
    }
  } else if (query.from || query.to) {
    const createdAt = {};
    const from = new Date(query.from);
    if (query.from && !Number.isNaN(from.getTime())) createdAt.gte = from;
    const to = new Date(query.to);
    if (query.to && !Number.isNaN(to.getTime())) {
      to.setDate(to.getDate() + 1);
      createdAt.lt = to;
    }
    if (Object.keys(createdAt).length > 0) where.createdAt = createdAt;
  }

  const [totalRecords, orders, byStatus] = await prisma.$transaction([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      skip,
      take: pageSize,
      include: {
        items: { select: { id: true, qty: true } },
        payment: { select: { paymentMethod: true, paymentStatus: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    // Counts for the status tabs, across all orders
    prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const statusCounts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]));
  for (const row of byStatus) statusCounts[row.status] = row._count._all;

  return {
    orders,
    statusCounts,
    pagination: {
      page,
      pageSize,
      limit: pageSize,
      totalRecords,
      totalPages: Math.ceil(totalRecords / pageSize),
    },
  };
};

const MAX_AMOUNT = 10000000; // ₹1 crore
const toWholeNumber = (value, label, min, max = MAX_AMOUNT) => {
  const number = Number(value);
  if (number > max) {
    throw new AppError(`${label} can be up to ${max.toLocaleString("en-IN")}.`, 400);
  }
  if (!Number.isInteger(number) || number < min) {
    throw new AppError(`${label} must be a whole number, ${min} or more.`, 400);
  }
  return number;
};

// Moves stock for one variant: a positive delta takes stock (more sold),
// a negative one puts it back.
const adjustStock = async (tx, { orderId, productId, variantId, sku, delta, note }) => {
  if (delta === 0) return;
  if (delta > 0) {
    const result = await tx.productVariant.updateMany({
      where: { id: variantId, qty: { gte: delta } },
      data: { qty: { decrement: delta } },
    });
    if (result.count === 0) {
      throw new AppError(`Not enough stock for SKU ${sku}.`, 400);
    }
  } else {
    await tx.productVariant.update({
      where: { id: variantId },
      data: { qty: { increment: -delta } },
    });
  }
  await tx.inventoryTransaction.create({
    data: {
      productId,
      variantId,
      orderId,
      qty: -delta,
      type: "ADJUSTMENT",
      notes: note,
    },
  });
};

// Applies the admin's item changes. Existing lines keep their id; new lines
// have only a variantId and are priced at the variant's current price.
const applyItemChanges = async (tx, order, items, notes) => {
  if (Array.isArray(items) && items.some((line) => !line || typeof line !== "object")) {
    throw new AppError("The order's items couldn't be read. Please try again.", 400);
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError("An order needs at least one item. Cancel it instead.", 400);
  }
  const existingById = new Map(order.items.map((item) => [item.id, item]));
  const keptIds = new Set();
  // Variants of the lines being kept, so a new line can't repeat one.
  const seenVariants = new Set(
    items
      .filter((line) => line.id)
      .map((line) => existingById.get(Number(line.id))?.variantId)
      .filter(Boolean),
  );

  for (const line of items) {
    const qty = toWholeNumber(line.qty, "Quantity", 1, 1000);

    if (line.id) {
      const existing = existingById.get(Number(line.id));
      if (!existing) {
        throw new AppError(`Item ${line.id} is not in this order.`, 400);
      }
      if (keptIds.has(existing.id)) {
        throw new AppError(`Item ${line.id} is listed twice.`, 400);
      }
      keptIds.add(existing.id);
      const unitPrice =
        line.unitPrice === undefined
          ? existing.unitPrice
          : toWholeNumber(line.unitPrice, `Price for ${existing.variantSku}`, 0);
      if (qty === existing.qty && unitPrice === existing.unitPrice) continue;

      if (existing.variantId) {
        await adjustStock(tx, {
          orderId: order.id,
          productId: existing.productId,
          variantId: existing.variantId,
          sku: existing.variantSku,
          delta: qty - existing.qty,
          note: `Admin changed quantity ${existing.qty} -> ${qty}`,
        });
      } else if (qty > existing.qty) {
        throw new AppError(`${existing.variantSku} no longer exists; its quantity can't be raised.`, 400);
      }
      await tx.orderItem.update({
        where: { id: existing.id },
        data: { qty, unitPrice, totalPrice: qty * unitPrice },
      });
      notes.push(
        qty !== existing.qty
          ? `${existing.variantSku}: qty ${existing.qty} -> ${qty}`
          : `${existing.variantSku}: price ${existing.unitPrice} -> ${unitPrice}`,
      );
      continue;
    }

    // New line
    const variantId = Number(line.variantId);
    if (!variantId) {
      throw new AppError("Choose a product variant for each new item.", 400);
    }
    if (seenVariants.has(variantId)) {
      throw new AppError("That variant is already in the order: change its quantity instead.", 400);
    }
    seenVariants.add(variantId);
    const variant = await tx.productVariant.findFirst({
      where: { id: variantId, deletedAt: null, isEnabled: true, product: { deletedAt: null } },
      include: { product: { select: { id: true, title: true } } },
    });
    if (!variant) {
      throw new AppError("That product variant is not available.", 400);
    }
    const unitPrice = variant.discountedPrice ?? variant.price;
    await adjustStock(tx, {
      orderId: order.id,
      productId: variant.productId,
      variantId,
      sku: variant.sku,
      delta: qty,
      note: "Admin added item",
    });
    const tax = order.sellerGstin ? (await taxOfProducts(tx, [variant.productId])).get(variant.productId) : null;
    await tx.orderItem.create({
      data: {
        ...tax,
        orderId: order.id,
        productId: variant.productId,
        variantId,
        productTitle: variant.product.title,
        variantSku: variant.sku,
        qty,
        unitPrice,
        totalPrice: qty * unitPrice,
      },
    });
    notes.push(`added ${variant.sku} x${qty}`);
  }

  // Lines left out were removed: put their stock back.
  for (const existing of order.items) {
    if (keptIds.has(existing.id)) continue;
    if (existing.variantId) {
      await adjustStock(tx, {
        orderId: order.id,
        productId: existing.productId,
        variantId: existing.variantId,
        sku: existing.variantSku,
        delta: -existing.qty,
        note: "Admin removed item",
      });
    }
    await tx.orderItem.delete({ where: { id: existing.id } });
    notes.push(`removed ${existing.variantSku}`);
  }
};

// One admin save: status, payment status, items, discount and shipping,
// plus a timeline entry describing what changed.
const updateOrder = async (orderId, payload = {}) => {
  if (payload.status === "CANCELLED") await online.refreshOrder(orderId);
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: Number(orderId) },
      include: { items: true, payment: true },
    });
    if (!order) {
      throw new AppError("Order not found.", 404);
    }
    if (order.status === "CANCELLED" || order.status === "DELIVERED") {
      throw new AppError(`This order is ${order.status.toLowerCase()} and can't be changed.`, 400);
    }
    // Refuse the save if the order changed since it was read (another tab,
    // a double click or the customer cancelling), so stock moves only once.
    const claimed = await tx.order.updateMany({
      where: { id: order.id, updatedAt: order.updatedAt },
      data: { updatedAt: new Date() },
    });
    if (claimed.count === 0) {
      throw new AppError("This order was just changed elsewhere. Reload it and try again.", 409);
    }

    const notes = [];
    const nextStatus = payload.status ?? order.status;
    if (!ORDER_STATUSES.includes(nextStatus)) {
      throw new AppError("Unknown order status.", 400);
    }
    const cancelling = nextStatus === "CANCELLED";
    if (order.payment?.paymentMethod === "RAZORPAY") {
      // Only Razorpay decides whether the money is there or went back.
      if (payload.paymentStatus !== undefined && payload.paymentStatus !== order.payment.paymentStatus) {
        throw new AppError("The status of an online payment is set by Razorpay and can't be changed by hand.", 400);
      }
      const changes = nextStatus !== order.status || ["items", "discount", "shippingCharge"].some((key) => payload[key] !== undefined);
      if (online.isUnpaid(order) && changes && !cancelling) {
        throw new AppError("The customer hasn't paid for this order yet. Until then you can only cancel it. It's cancelled by itself if it isn't paid in time.", 400);
      }
    }
    if (cancelling && STATUS_STEP[order.status] >= STATUS_STEP.SHIPPED) {
      throw new AppError("The order has already been shipped and can't be cancelled.", 400);
    }
    if (!cancelling && STATUS_STEP[nextStatus] < STATUS_STEP[order.status]) {
      throw new AppError(
        `An order can't move back from ${order.status} to ${nextStatus}.`,
        400,
      );
    }

    // Items and charges (ignored when cancelling)
    const editsItems =
      !cancelling &&
      (payload.items !== undefined ||
        payload.discount !== undefined ||
        payload.shippingCharge !== undefined);
    if (editsItems) {
      if (!EDITABLE_STATUSES.includes(order.status)) {
        throw new AppError("Items and charges can't be changed after the order has shipped.", 400);
      }
      const notesBefore = notes.length;
      if (payload.items !== undefined) {
        await applyItemChanges(tx, order, payload.items, notes);
      }
      const itemsChanged = notes.length > notesBefore;
      const items = await tx.orderItem.findMany({ where: { orderId: order.id } });
      const subtotal = items.reduce((sum, item) => sum + item.totalPrice, 0);
      const shippingCharge =
        payload.shippingCharge === undefined
          ? order.shippingCharge
          : toWholeNumber(payload.shippingCharge, "Shipping", 0);
      const discount = Math.min(
        payload.discount === undefined
          ? order.discount
          : toWholeNumber(payload.discount, "Discount", 0),
        subtotal,
      );
      const chargesChanged =
        shippingCharge !== order.shippingCharge || discount !== order.discount;
      // Unchanged orders keep their stored totals (some differ by a rupee
      // of rounding from checkout).
      const grandTotal =
        itemsChanged || chargesChanged
          ? subtotal - discount + shippingCharge
          : order.grandTotal;
      if (grandTotal !== order.grandTotal) {
        if (order.payment?.paymentStatus === "SUCCESS") {
          throw new AppError(
            "This order is already paid, so its total can't change. Refund or collect the difference outside the store first.",
            400,
          );
        }
        notes.push(`total ${order.grandTotal} -> ${grandTotal}`);
      }
      if (shippingCharge !== order.shippingCharge) notes.push(`shipping ${order.shippingCharge} -> ${shippingCharge}`);
      if (discount !== order.discount) notes.push(`discount ${order.discount} -> ${discount}`);
      if (itemsChanged || chargesChanged) {
        await tx.order.update({
          where: { id: order.id },
          data: { subtotal, shippingCharge, discount, grandTotal },
        });
      }
      if ((itemsChanged || chargesChanged) && order.payment && order.payment.amount !== grandTotal) {
        await tx.payment.update({
          where: { id: order.payment.id },
          data: { amount: grandTotal },
        });
      }
    }

    // Status
    let refundId = null;
    if (nextStatus !== order.status) {
      if (cancelling) {
        refundId = await online.onCancel(tx, order.id);
        if (refundId) notes.push("refund through Razorpay started");
        // Put back the stock of everything in the order.
        await incrementInventory(tx, order.id, order.items);
      }
      await tx.order.update({ where: { id: order.id }, data: { status: nextStatus } });
      // A GST invoice has to be dated no later than the day the goods leave.
      if (order.sellerGstin && !cancelling && STATUS_STEP[nextStatus] >= STATUS_STEP.SHIPPED) await issueInvoice(tx, order);
    }

    // Payment status. Cash on delivery counts as paid once delivered.
    let nextPayment = payload.paymentStatus ?? order.payment?.paymentStatus;
    if (
      nextStatus === "DELIVERED" &&
      order.payment?.paymentMethod === "COD" &&
      nextPayment === "PENDING"
    ) {
      nextPayment = "SUCCESS";
      notes.push("cash collected on delivery");
    }
    if (order.payment && nextPayment !== order.payment.paymentStatus) {
      if (!PAYMENT_STATUSES.includes(nextPayment)) {
        throw new AppError("Unknown payment status.", 400);
      }
      await tx.payment.update({
        where: { id: order.payment.id },
        data: { paymentStatus: nextPayment, refundedAmount: nextPayment === "REFUNDED" ? order.payment.amount : 0 },
      });
      notes.push(`payment ${order.payment.paymentStatus} -> ${nextPayment}`);
    }

    const remark = String(payload.remark ?? "").trim();
    if (nextStatus === order.status && notes.length === 0 && !remark) {
      throw new AppError("Nothing to save: no changes were made.", 400);
    }
    await createOrderStatusHistory(tx, {
      orderId: order.id,
      status: nextStatus,
      remarks: [remark, notes.join("; ")].filter(Boolean).join(" | ") || null,
    });
    return { id: order.id, statusChanged: nextStatus !== order.status, status: nextStatus, refundId };
  }).then(async ({ id, statusChanged, status, refundId }) => {
    if (refundId) await refunds.send(refundId);
    if (statusChanged) notify.statusChanged(id, status);
    return getOrderById(id);
  });
};

// Kept for the PATCH /:id/status route.
const updateStatus = (orderId, status, remark) =>
  updateOrder(orderId, { status, remark });
const cancelOrder = async (id, userId, remark) => {
  const own = await prisma.order.count({ where: { id: Number(id), userId: Number(userId) } });
  if (own) await online.refreshOrder(id);
  let refundId = null;
  const cancelled = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: Number(id), userId: Number(userId) },
      include: { items: true, payment: true },
    });
    if (!order) {
      throw new AppError("Order not found.", 404);
    }
    if (order.status === "CANCELLED") {
      throw new AppError("The order is already cancelled.", 400);
    }
    // An online order is PAID as soon as it is paid, before the store does anything.
    const early = order.status === "PENDING" || (order.status === "PAID" && order.payment?.paymentMethod === "RAZORPAY");
    if (!early) {
      throw new AppError("The order can not be cancelled at this stage.", 400);
    }
    // Only one request can cancel it, so stock is put back once.
    const claimed = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: "CANCELLED" },
    });
    if (claimed.count === 0) {
      throw new AppError("This order was just changed. Reload the page and try again.", 409);
    }
    refundId = await online.onCancel(tx, order.id);
    await incrementInventory(tx, order.id, order.items);
    await createOrderStatusHistory(tx, {
      orderId: order.id,
      status: "CANCELLED",
      remarks: remark || "Cancelled by customer",
    });
    return tx.order.findUnique({ where: { id: order.id } });
  });
  if (refundId) await refunds.send(refundId);
  notify.statusChanged(cancelled.id, "CANCELLED", { cancelledByCustomer: true });
  return cancelled;
};

module.exports = {
  getUserOrders,
  getOrderById,
  getAllOrders,
  updateStatus,
  cancelOrder,
  getOrderByOrderNumber,
  updateOrder,
};