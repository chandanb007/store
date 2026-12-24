const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");

/*
 * Reports for the admin Reports Hub.
 *
 * Definitions used everywhere:
 * - An order belongs to the day it was placed (createdAt, server local time).
 * - Revenue = grandTotal of orders that are not cancelled.
 * - Every report covers [from, to] inclusive, and most compare with the
 *   period of the same length just before it.
 * Data is aggregated in memory: fine for this store's size; move the heavy
 * parts to SQL if order volume grows into the hundreds of thousands.
 */

const DAY = 24 * 60 * 60 * 1000;
const GRANULARITIES = ["day", "week", "month"];
const OPEN_STATUSES = ["PENDING", "PAID", "PROCESSING", "SHIPPED"];

const parseDay = (value, label) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  if (!match) throw new AppError(`${label} must be a date like 2026-01-31.`, 400);
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  // 31 February would silently become 2 March.
  if (toKey(date) !== match[0]) throw new AppError(`${label} is not a valid date.`, 400);
  return date;
};

const toKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const addDays = (date, days) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

// from/to are inclusive days; `end` is the exclusive upper bound.
const parseRange = (query) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const to = query.to ? parseDay(query.to, "to") : today;
  const from = query.from ? parseDay(query.from, "from") : addDays(to, -29);
  if (from > to) throw new AppError("The start date must be before the end date.", 400);
  const days = Math.round((to - from) / DAY) + 1;
  if (days > 3700) throw new AppError("Pick a range of ten years or less.", 400);
  const end = addDays(to, 1);
  const prevFrom = addDays(from, -days);
  let granularity = query.groupBy;
  if (granularity && !GRANULARITIES.includes(granularity)) {
    throw new AppError("groupBy must be day, week or month.", 400);
  }
  granularity ??= days <= 31 ? "day" : days <= 183 ? "week" : "month";
  return { from, to, end, days, prevFrom, prevEnd: from, granularity };
};

const rangeInfo = (range) => ({
  from: toKey(range.from),
  to: toKey(range.to),
  days: range.days,
  previousFrom: toKey(range.prevFrom),
  previousTo: toKey(addDays(range.prevEnd, -1)),
  granularity: range.granularity,
});

// Start of the bucket a date falls in (weeks start on Monday).
const bucketStart = (date, granularity) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  if (granularity === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (granularity === "month") d.setDate(1);
  return d;
};

// Every bucket in the range, so empty periods show as zero, not as gaps.
const emptyBuckets = (range, make) => {
  const buckets = new Map();
  let cursor = bucketStart(range.from, range.granularity);
  while (cursor < range.end) {
    buckets.set(toKey(cursor), { period: toKey(cursor), ...make() });
    cursor =
      range.granularity === "month"
        ? new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
        : addDays(cursor, range.granularity === "week" ? 7 : 1);
  }
  return buckets;
};

const isCounted = (order) => order.status !== "CANCELLED";
const sum = (list, pick) => list.reduce((total, item) => total + (pick(item) || 0), 0);
const change = (current, previous) =>
  previous ? Math.round(((current - previous) / previous) * 1000) / 10 : current ? null : 0;
const inRange = (date, start, end) => date >= start && date < end;

const ordersBetween = (start, end, include) =>
  prisma.order.findMany({
    where: { createdAt: { gte: start, lt: end } },
    include,
    orderBy: { createdAt: "asc" },
  });

const salesTotals = (orders) => {
  const counted = orders.filter(isCounted);
  const revenue = sum(counted, (o) => o.grandTotal);
  return {
    revenue,
    orders: counted.length,
    averageOrder: counted.length ? Math.round(revenue / counted.length) : 0,
    itemsSold: sum(counted, (o) => sum(o.items, (i) => i.qty)),
    discount: sum(counted, (o) => o.discount),
    shipping: sum(counted, (o) => o.shippingCharge),
    cancelled: orders.length - counted.length,
    cancelledValue: sum(orders.filter((o) => !isCounted(o)), (o) => o.grandTotal),
  };
};

/* ------------------------------------------------------------------ Sales */

const getSalesReport = async (range) => {
  const include = { items: { select: { qty: true } }, payment: true };
  const [orders, previous] = await Promise.all([
    ordersBetween(range.from, range.end, include),
    ordersBetween(range.prevFrom, range.prevEnd, include),
  ]);
  const current = salesTotals(orders);
  const before = salesTotals(previous);
  const kpis = Object.fromEntries(
    Object.keys(current).map((key) => [
      key,
      { value: current[key], previous: before[key], change: change(current[key], before[key]) },
    ]),
  );
  const totalOrders = orders.length;
  kpis.cancellationRate = {
    value: totalOrders ? Math.round((current.cancelled / totalOrders) * 1000) / 10 : 0,
    previous: previous.length ? Math.round((before.cancelled / previous.length) * 1000) / 10 : 0,
  };

  const trend = emptyBuckets(range, () => ({ revenue: 0, orders: 0, itemsSold: 0, cancelled: 0 }));
  for (const order of orders) {
    const bucket = trend.get(toKey(bucketStart(order.createdAt, range.granularity)));
    if (!bucket) continue;
    if (isCounted(order)) {
      bucket.revenue += order.grandTotal;
      bucket.orders += 1;
      bucket.itemsSold += sum(order.items, (i) => i.qty);
    } else {
      bucket.cancelled += 1;
    }
  }

  const byStatus = {};
  for (const order of orders) {
    byStatus[order.status] ??= { status: order.status, orders: 0, value: 0 };
    byStatus[order.status].orders += 1;
    byStatus[order.status].value += order.grandTotal;
  }

  const byMethod = {};
  const collection = { received: 0, awaiting: 0, failed: 0, refunded: 0 };
  for (const order of orders.filter(isCounted)) {
    const method = order.payment?.paymentMethod ?? "UNKNOWN";
    byMethod[method] ??= { method, orders: 0, revenue: 0 };
    byMethod[method].orders += 1;
    byMethod[method].revenue += order.grandTotal;
    const status = order.payment?.paymentStatus;
    // Part of a paid order may have been refunded after a return.
    const refunded = status === "REFUNDED" ? order.payment.refundedAmount || order.grandTotal : order.payment?.refundedAmount ?? 0;
    collection.refunded += refunded;
    if (status === "SUCCESS" || status === "REFUNDED") collection.received += Math.max(order.grandTotal - refunded, 0);
    else if (status === "FAILED") collection.failed += order.grandTotal;
    else collection.awaiting += order.grandTotal;
  }

  return {
    kpis,
    trend: [...trend.values()],
    byStatus: Object.values(byStatus).sort((a, b) => b.orders - a.orders),
    byPaymentMethod: Object.values(byMethod).sort((a, b) => b.revenue - a.revenue),
    collection,
  };
};

/* --------------------------------------------------------------- Products */

const getProductReport = async (range) => {
  const [items, previousItems, variants, wishlist, carts] = await Promise.all([
    prisma.orderItem.findMany({
      where: { order: { createdAt: { gte: range.from, lt: range.end }, status: { not: "CANCELLED" } } },
      include: { product: { select: { category: { select: { id: true, name: true } } } } },
    }),
    prisma.orderItem.findMany({
      where: { order: { createdAt: { gte: range.prevFrom, lt: range.prevEnd }, status: { not: "CANCELLED" } } },
      select: { variantId: true, variantSku: true, qty: true, totalPrice: true },
    }),
    prisma.productVariant.findMany({
      where: { deletedAt: null, product: { deletedAt: null } },
      select: {
        id: true, sku: true, qty: true, price: true, discountedPrice: true, isEnabled: true, createdAt: true,
        product: { select: { id: true, title: true, isEnabled: true, category: { select: { name: true } } } },
      },
    }),
    prisma.wishListItem.groupBy({ by: ["productVariantId"], _count: { _all: true } }),
    prisma.cartItem.groupBy({ by: ["variantId"], _sum: { qty: true }, _count: { _all: true } }),
  ]);

  const key = (item) => (item.variantId ? `v${item.variantId}` : `s${item.variantSku}`);
  const previousByKey = new Map();
  for (const item of previousItems) {
    const entry = previousByKey.get(key(item)) ?? { units: 0, revenue: 0 };
    entry.units += item.qty;
    entry.revenue += item.totalPrice;
    previousByKey.set(key(item), entry);
  }

  const byVariant = new Map();
  const byCategory = new Map();
  for (const item of items) {
    const row = byVariant.get(key(item)) ?? {
      variantId: item.variantId,
      productId: item.productId,
      productTitle: item.productTitle,
      sku: item.variantSku,
      category: item.product?.category?.name ?? "Uncategorised",
      units: 0,
      revenue: 0,
      orders: new Set(),
    };
    row.units += item.qty;
    row.revenue += item.totalPrice;
    row.orders.add(item.orderId);
    byVariant.set(key(item), row);

    const categoryName = item.product?.category?.name ?? "Uncategorised";
    const category = byCategory.get(categoryName) ?? { category: categoryName, units: 0, revenue: 0, orders: new Set() };
    category.units += item.qty;
    category.revenue += item.totalPrice;
    category.orders.add(item.orderId);
    byCategory.set(categoryName, category);
  }
  const totalRevenue = sum(items, (i) => i.totalPrice);

  const variantById = new Map(variants.map((v) => [v.id, v]));
  const topProducts = [...byVariant.values()]
    .map((row) => {
      const prev = previousByKey.get(row.variantId ? `v${row.variantId}` : `s${row.sku}`);
      return {
        ...row,
        orders: row.orders.size,
        share: totalRevenue ? Math.round((row.revenue / totalRevenue) * 1000) / 10 : 0,
        previousUnits: prev?.units ?? 0,
        unitsChange: change(row.units, prev?.units ?? 0),
        stock: row.variantId ? variantById.get(row.variantId)?.qty ?? null : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const categories = [...byCategory.values()]
    .map((row) => ({
      ...row,
      orders: row.orders.size,
      share: totalRevenue ? Math.round((row.revenue / totalRevenue) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  // Sellable variants that sold nothing in the range (older than the range
  // start, so new listings aren't flagged).
  const soldIds = new Set(items.map((i) => i.variantId).filter(Boolean));
  const noSales = variants
    .filter((v) => v.isEnabled && v.product.isEnabled && !soldIds.has(v.id) && v.createdAt < range.from)
    .map((v) => ({
      variantId: v.id,
      productTitle: v.product.title,
      sku: v.sku,
      category: v.product.category?.name ?? "Uncategorised",
      stock: v.qty,
      price: v.discountedPrice ?? v.price,
      stockValue: v.qty * (v.discountedPrice ?? v.price),
    }))
    .sort((a, b) => b.stockValue - a.stockValue);

  // Demand that hasn't turned into orders yet (current, not range-bound).
  const demand = [
    ...new Set([...wishlist.map((w) => w.productVariantId), ...carts.map((c) => c.variantId)]),
  ]
    .map((variantId) => {
      const v = variantById.get(variantId);
      const wish = wishlist.find((w) => w.productVariantId === variantId);
      const cart = carts.find((c) => c.variantId === variantId);
      return {
        variantId,
        productTitle: v?.product.title ?? "Removed product",
        sku: v?.sku ?? "-",
        wishlisted: wish?._count._all ?? 0,
        inCarts: cart?._count._all ?? 0,
        cartUnits: cart?._sum.qty ?? 0,
        stock: v?.qty ?? 0,
      };
    })
    .sort((a, b) => b.wishlisted + b.inCarts - (a.wishlisted + a.inCarts));

  return {
    summary: {
      revenue: totalRevenue,
      units: sum(items, (i) => i.qty),
      productsSold: byVariant.size,
      noSales: noSales.length,
    },
    topProducts,
    categories,
    noSales,
    demand,
  };
};

/* -------------------------------------------------------------- Inventory */

const getInventoryReport = async (range, query) => {
  // 0 is a choice too: only what has run out.
  const asked = String(query.lowStock ?? "").trim();
  const lowStock = asked !== "" && Number.isFinite(Number(asked)) ? Math.max(Number(asked), 0) : 5;
  const salesStart = addDays(range.to, -29);
  const [variants, movements, recentSales] = await Promise.all([
    prisma.productVariant.findMany({
      where: { deletedAt: null, product: { deletedAt: null } },
      select: {
        id: true, sku: true, qty: true, price: true, discountedPrice: true, isEnabled: true,
        product: { select: { title: true, isEnabled: true, category: { select: { name: true } } } },
      },
    }),
    prisma.inventoryTransaction.findMany({
      where: { createdAt: { gte: range.from, lt: range.end } },
      include: { product: { select: { title: true } }, order: { select: { orderNumber: true } } },
      orderBy: { createdAt: "desc" },
    }),
    // Last 30 days of sales up to the end of the range, for days of cover.
    prisma.orderItem.groupBy({
      by: ["variantId"],
      where: { order: { createdAt: { gte: salesStart, lt: range.end }, status: { not: "CANCELLED" } } },
      _sum: { qty: true },
    }),
  ]);

  const soldLast30 = new Map(recentSales.map((row) => [row.variantId, row._sum.qty ?? 0]));
  const skuById = new Map(variants.map((v) => [v.id, v.sku]));
  const stock = variants
    .map((v) => {
      const price = v.discountedPrice ?? v.price;
      const perDay = (soldLast30.get(v.id) ?? 0) / 30;
      const state = v.qty <= 0 ? "OUT" : v.qty <= lowStock ? "LOW" : "OK";
      return {
        variantId: v.id,
        productTitle: v.product.title,
        sku: v.sku,
        category: v.product.category?.name ?? "Uncategorised",
        sellable: v.isEnabled && v.product.isEnabled,
        stock: v.qty,
        price,
        stockValue: Math.max(v.qty, 0) * price,
        soldLast30: soldLast30.get(v.id) ?? 0,
        // How long the stock lasts at the last 30 days' pace.
        daysOfCover: perDay ? Math.floor(v.qty / perDay) : null,
        state,
      };
    })
    .sort((a, b) => a.stock - b.stock);

  const byType = {};
  for (const move of movements) {
    byType[move.type] ??= { type: move.type, entries: 0, units: 0 };
    byType[move.type].entries += 1;
    byType[move.type].units += move.qty;
  }

  return {
    lowStockThreshold: lowStock,
    summary: {
      variants: stock.length,
      units: sum(stock, (s) => Math.max(s.stock, 0)),
      stockValue: sum(stock, (s) => s.stockValue),
      outOfStock: stock.filter((s) => s.state === "OUT").length,
      lowStock: stock.filter((s) => s.state === "LOW").length,
      // Selling items that will run out within two weeks.
      runningOut: stock.filter((s) => s.daysOfCover !== null && s.daysOfCover < 14 && s.state !== "OUT").length,
    },
    stock,
    movementsByType: Object.values(byType),
    movements: movements.slice(0, 200).map((move) => ({
      id: move.id,
      at: move.createdAt,
      type: move.type,
      qty: move.qty,
      productTitle: move.product?.title,
      sku: move.variantId ? skuById.get(move.variantId) ?? `#${move.variantId}` : "-",
      orderNumber: move.order?.orderNumber ?? null,
      notes: move.notes,
    })),
    movementsTotal: movements.length,
  };
};

/* -------------------------------------------------------------- Customers */

const getCustomerReport = async (range) => {
  const [signups, previousSignups, orders, firstOrders, lifetime, users] = await Promise.all([
    prisma.user.findMany({
      where: { role: "CUSTOMER", createdAt: { gte: range.from, lt: range.end } },
      select: { createdAt: true },
    }),
    prisma.user.count({ where: { role: "CUSTOMER", createdAt: { gte: range.prevFrom, lt: range.prevEnd } } }),
    prisma.order.findMany({
      where: { createdAt: { gte: range.from, lt: range.end }, status: { not: "CANCELLED" } },
      select: { userId: true, grandTotal: true, createdAt: true },
    }),
    // Each buyer's first ever order, to split first-time from returning.
    prisma.order.groupBy({
      by: ["userId"],
      where: { status: { not: "CANCELLED" } },
      _min: { createdAt: true },
    }),
    prisma.order.groupBy({
      by: ["userId"],
      where: { status: { not: "CANCELLED" } },
      _count: { _all: true },
      _sum: { grandTotal: true },
    }),
    prisma.user.findMany({ select: { id: true, firstName: true, lastName: true, email: true, role: true } }),
  ]);

  const firstOrderAt = new Map(firstOrders.map((row) => [row.userId, row._min.createdAt]));
  const userById = new Map(users.map((u) => [u.id, u]));

  const trend = emptyBuckets(range, () => ({ signups: 0, firstTimeBuyers: 0, returningBuyers: 0 }));
  for (const user of signups) {
    const bucket = trend.get(toKey(bucketStart(user.createdAt, range.granularity)));
    if (bucket) bucket.signups += 1;
  }
  // A buyer counts once per bucket: first-time in the bucket of their first
  // ever order, returning otherwise.
  const seen = new Set();
  const buyers = new Map();
  for (const order of orders) {
    const period = toKey(bucketStart(order.createdAt, range.granularity));
    const first = firstOrderAt.get(order.userId);
    const isFirst = first && toKey(bucketStart(first, range.granularity)) === period;
    const seenKey = `${period}:${order.userId}`;
    if (!seen.has(seenKey)) {
      seen.add(seenKey);
      const bucket = trend.get(period);
      if (bucket) bucket[isFirst ? "firstTimeBuyers" : "returningBuyers"] += 1;
    }
    const buyer = buyers.get(order.userId) ?? { userId: order.userId, orders: 0, spent: 0, lastOrderAt: null };
    buyer.orders += 1;
    buyer.spent += order.grandTotal;
    buyer.lastOrderAt = order.createdAt;
    buyers.set(order.userId, buyer);
  }

  const newBuyers = [...buyers.keys()].filter((id) => inRange(firstOrderAt.get(id), range.from, range.end)).length;
  const repeatCustomers = lifetime.filter((row) => row._count._all >= 2).length;
  const lifetimeRevenue = sum(lifetime, (row) => row._sum.grandTotal);
  const revenue = sum(orders, (o) => o.grandTotal);

  const describe = (id) => {
    const user = userById.get(id);
    return {
      name: user ? [user.firstName, user.lastName].filter(Boolean).join(" ") : `User #${id}`,
      email: user?.email ?? null,
      role: user?.role ?? null,
    };
  };

  return {
    summary: {
      signups: { value: signups.length, previous: previousSignups, change: change(signups.length, previousSignups) },
      buyers: buyers.size,
      newBuyers,
      returningBuyers: buyers.size - newBuyers,
      revenuePerBuyer: buyers.size ? Math.round(revenue / buyers.size) : 0,
      // All-time figures
      repeatRate: lifetime.length ? Math.round((repeatCustomers / lifetime.length) * 1000) / 10 : 0,
      averageLifetimeValue: lifetime.length ? Math.round(lifetimeRevenue / lifetime.length) : 0,
    },
    trend: [...trend.values()],
    topCustomers: [...buyers.values()]
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 50)
      .map((buyer) => {
        const life = lifetime.find((row) => row.userId === buyer.userId);
        return {
          ...buyer,
          ...describe(buyer.userId),
          lifetimeOrders: life?._count._all ?? 0,
          lifetimeSpent: life?._sum.grandTotal ?? 0,
          firstOrderAt: firstOrderAt.get(buyer.userId),
        };
      }),
  };
};

/* ---------------------------------------------------------------- Coupons */

const couponState = (coupon, now = new Date()) => {
  if (!coupon) return "Deleted";
  if (!coupon.isEnabled) return "Disabled";
  if (now < coupon.startDate) return "Scheduled";
  if (now > coupon.endDate) return "Expired";
  if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) return "Used up";
  return "Active";
};

const getCouponReport = async (range) => {
  const [orders, coupons] = await Promise.all([
    prisma.order.findMany({
      where: { createdAt: { gte: range.from, lt: range.end }, status: { not: "CANCELLED" } },
      select: { couponCode: true, couponName: true, discount: true, grandTotal: true, subtotal: true, userId: true },
    }),
    prisma.coupon.findMany(),
  ]);
  const withCoupon = orders.filter((o) => o.couponCode);
  const byCode = new Map();
  for (const order of withCoupon) {
    const row = byCode.get(order.couponCode) ?? {
      code: order.couponCode,
      name: order.couponName,
      uses: 0,
      customers: new Set(),
      discount: 0,
      revenue: 0,
    };
    row.uses += 1;
    row.customers.add(order.userId);
    row.discount += order.discount;
    row.revenue += order.grandTotal;
    byCode.set(order.couponCode, row);
  }
  const couponByCode = new Map(coupons.map((c) => [c.code, c]));
  const rows = [...byCode.values()].map((row) => {
    const coupon = couponByCode.get(row.code);
    return {
      ...row,
      customers: row.customers.size,
      averageDiscount: row.uses ? Math.round(row.discount / row.uses) : 0,
      // Revenue earned per rupee of discount given.
      returnOnDiscount: row.discount ? Math.round((row.revenue / row.discount) * 10) / 10 : null,
      discountType: coupon?.discountType ?? null,
      discountValue: coupon?.discountValue ?? null,
      state: couponState(coupon),
      endDate: coupon?.endDate ?? null,
    };
  });

  const usedCodes = new Set(byCode.keys());
  return {
    summary: {
      ordersWithCoupon: withCoupon.length,
      couponShare: orders.length ? Math.round((withCoupon.length / orders.length) * 1000) / 10 : 0,
      discount: sum(withCoupon, (o) => o.discount),
      revenue: sum(withCoupon, (o) => o.grandTotal),
      averageOrderWithCoupon: withCoupon.length ? Math.round(sum(withCoupon, (o) => o.grandTotal) / withCoupon.length) : 0,
      averageOrderWithout: orders.length - withCoupon.length
        ? Math.round(sum(orders.filter((o) => !o.couponCode), (o) => o.grandTotal) / (orders.length - withCoupon.length))
        : 0,
    },
    coupons: rows.sort((a, b) => b.uses - a.uses),
    unused: coupons
      .filter((c) => !usedCodes.has(c.code))
      .map((c) => ({
        code: c.code,
        name: c.name,
        discountType: c.discountType,
        discountValue: c.discountValue,
        state: couponState(c),
        endDate: c.endDate,
      })),
  };
};

/* ------------------------------------------------------------- Operations */

const getOperationsReport = async (range) => {
  const now = new Date();
  const [open, delivered, placed] = await Promise.all([
    prisma.order.findMany({
      where: { status: { in: OPEN_STATUSES } },
      select: { id: true, orderNumber: true, status: true, createdAt: true, fullName: true, grandTotal: true, city: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.orderStatusHistory.findMany({
      where: { status: "DELIVERED", createdAt: { gte: range.from, lt: range.end } },
      include: { order: { select: { createdAt: true, orderStatusHistory: { where: { status: "DELIVERED" }, orderBy: { id: "asc" }, take: 1, select: { id: true } } } } },
    }),
    prisma.order.findMany({
      where: { createdAt: { gte: range.from, lt: range.end } },
      select: { status: true, city: true, state: true, grandTotal: true },
    }),
  ]);

  const ageBuckets = [
    ["Under 1 day", 0, 1],
    ["1–3 days", 1, 3],
    ["3–7 days", 3, 7],
    ["Over 7 days", 7, Infinity],
  ];
  const ageDays = (date) => (now - new Date(date)) / DAY;
  const backlog = OPEN_STATUSES.map((status) => {
    const list = open.filter((o) => o.status === status);
    return {
      status,
      orders: list.length,
      value: sum(list, (o) => o.grandTotal),
      ...Object.fromEntries(
        ageBuckets.map(([label, min, max]) => [
          label,
          list.filter((o) => ageDays(o.createdAt) >= min && ageDays(o.createdAt) < max).length,
        ]),
      ),
    };
  });

  // Time from placing to delivery, for orders delivered in the range.
  // Later entries of a delivered order (such as a failed refund) carry the same
  // status, so only its first one is the delivery.
  const fulfilmentHours = delivered
    .filter((entry) => entry.id === entry.order.orderStatusHistory[0].id)
    .map((entry) => (entry.createdAt - entry.order.createdAt) / (60 * 60 * 1000))
    .filter((hours) => hours >= 0)
    .sort((a, b) => a - b);
  const median = fulfilmentHours.length
    ? fulfilmentHours[Math.floor((fulfilmentHours.length - 1) / 2)]
    : null;

  const byLocation = new Map();
  for (const order of placed.filter(isCounted)) {
    const keyName = `${order.city}, ${order.state}`;
    const row = byLocation.get(keyName) ?? { location: keyName, orders: 0, revenue: 0 };
    row.orders += 1;
    row.revenue += order.grandTotal;
    byLocation.set(keyName, row);
  }

  return {
    summary: {
      openOrders: open.length,
      openValue: sum(open, (o) => o.grandTotal),
      // Not yet shipped and older than 3 days: needs attention.
      overdue: open.filter((o) => o.status !== "SHIPPED" && ageDays(o.createdAt) > 3).length,
      deliveredInRange: fulfilmentHours.length,
      averageDeliveryHours: fulfilmentHours.length ? Math.round(sum(fulfilmentHours, (h) => h) / fulfilmentHours.length) : null,
      medianDeliveryHours: median === null ? null : Math.round(median),
      cancellationRate: placed.length
        ? Math.round((placed.filter((o) => o.status === "CANCELLED").length / placed.length) * 1000) / 10
        : 0,
    },
    ageBuckets: ageBuckets.map(([label]) => label),
    backlog,
    oldestOpen: open
      .filter((o) => o.status !== "SHIPPED")
      .slice(0, 25)
      .map((o) => ({ ...o, ageDays: Math.floor(ageDays(o.createdAt)) })),
    topLocations: [...byLocation.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 15),
  };
};

const REPORTS = {
  sales: getSalesReport,
  products: getProductReport,
  inventory: getInventoryReport,
  customers: getCustomerReport,
  coupons: getCouponReport,
  operations: getOperationsReport,
};

const getReport = async (type, query = {}) => {
  const build = Object.hasOwn(REPORTS, type) ? REPORTS[type] : null;
  if (!build) throw new AppError("Unknown report.", 404);
  const range = parseRange(query);
  return { type, range: rangeInfo(range), generatedAt: new Date(), ...(await build(range, query)) };
};

module.exports = { getReport, REPORT_TYPES: Object.keys(REPORTS) };
