const { countFailed } = require("./payments/refunds.js");
const fs = require("fs/promises");
const path = require("path");
const prisma = require("../config/prisma.js");
const { buildMediaUrl } = require("../helpers/urlHelper.js");
const AppError = require("../utils/appError.js");
const inTurn = require("../helpers/oneAtATime.js")();

/*
 * Admin Stats Overview. Uses the same rules as the Reports Hub:
 * a sale is any order that isn't cancelled, valued at its grand total.
 */

const DAY = 24 * 60 * 60 * 1000;
const OPEN_STATUSES = ["PENDING", "PAID", "PROCESSING", "SHIPPED"];
const ALL_STATUSES = [...OPEN_STATUSES, "DELIVERED", "CANCELLED"];
const LOW_STOCK = 5;
const OVERDUE_DAYS = 3;

// The monthly sales goal lives next to the theme settings (server/data, git-ignored).
const GOALS_FILE = process.env.GOALS_FILE || path.join(__dirname, "../../data/goals.json");

const RANGES = {
  today: { label: "Today", days: 1, bucket: "hour" },
  "7d": { label: "Last 7 days", days: 7, bucket: "day" },
  "30d": { label: "Last 30 days", days: 30, bucket: "day" },
  "90d": { label: "Last 90 days", days: 90, bucket: "week" },
  month: { label: "This month", bucket: "day" },
  "12m": { label: "Last 12 months", bucket: "month" },
};

const startOfDay = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};
const addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};
const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const sum = (list, pick) => list.reduce((total, item) => total + (pick(item) || 0), 0);
const change = (current, previous) =>
  previous ? Math.round(((current - previous) / previous) * 1000) / 10 : current ? null : 0;
const isSale = (order) => order.status !== "CANCELLED";

// Current period up to now, and the same length of time just before it.
const resolveRange = (key = "30d", now = new Date()) => {
  const config = Object.hasOwn(RANGES, key) ? RANGES[key] : null;
  if (!config) throw new AppError(`range must be one of: ${Object.keys(RANGES).join(", ")}.`, 400);
  const today = startOfDay(now);
  let from;
  let prevFrom;
  if (key === "month") {
    from = new Date(today.getFullYear(), today.getMonth(), 1);
    prevFrom = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  } else if (key === "12m") {
    // This month plus the 11 before it, against the 12 months before that.
    from = new Date(today.getFullYear(), today.getMonth() - 11, 1);
    prevFrom = new Date(today.getFullYear(), today.getMonth() - 23, 1);
  } else {
    from = addDays(today, -(config.days - 1));
    prevFrom = addDays(from, -config.days);
  }
  // The previous period covers the same elapsed time, so "so far today"
  // compares with "yesterday up to this time", not all of yesterday.
  const elapsed = now - from;
  const prevEnd = new Date(Math.min(prevFrom.getTime() + elapsed, from.getTime()));
  return { key, label: config.label, bucket: config.bucket, from, end: now, prevFrom, prevEnd };
};

const bucketKey = (date, bucket) => {
  const d = new Date(date);
  if (bucket === "hour") return `${dayKey(d)}T${String(d.getHours()).padStart(2, "0")}`;
  d.setHours(0, 0, 0, 0);
  if (bucket === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (bucket === "month") d.setDate(1);
  return dayKey(d);
};

// Every bucket in the range, so quiet periods show as zero instead of gaps.
const emptyTrend = (range) => {
  const buckets = new Map();
  if (range.bucket === "hour") {
    for (let h = 0; h < 24; h += 1) {
      const d = new Date(range.from);
      d.setHours(h);
      buckets.set(bucketKey(d, "hour"), { period: bucketKey(d, "hour"), revenue: 0, orders: 0 });
    }
    return buckets;
  }
  let cursor = new Date(range.from);
  while (cursor < range.end) {
    const key = bucketKey(cursor, range.bucket);
    if (!buckets.has(key)) buckets.set(key, { period: key, revenue: 0, orders: 0 });
    cursor = addDays(cursor, 1);
  }
  return buckets;
};

/* ------------------------------------------------------------- Monthly goal */

const readGoals = () => inTurn(async () => {
  try {
    const goals = JSON.parse(await fs.readFile(GOALS_FILE, "utf8"));
    const target = Number(goals.monthlyTarget);
    return { monthlyTarget: Number.isInteger(target) && target > 0 ? target : null };
  } catch (error) {
    if (error.code !== "ENOENT") console.error("goals.json unreadable:", error.message);
    return { monthlyTarget: null };
  }
});

const saveGoals = async ({ monthlyTarget } = {}) => {
  let target = null;
  if (monthlyTarget !== null && monthlyTarget !== "" && monthlyTarget !== undefined) {
    target = Number(monthlyTarget);
    if (!Number.isInteger(target) || target < 1 || target > 1e10) {
      throw new AppError("The monthly goal must be a whole number of rupees above 0.", 400);
    }
  }
  await inTurn(async () => {
    await fs.mkdir(path.dirname(GOALS_FILE), { recursive: true });
    const temp = `${GOALS_FILE}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify({ monthlyTarget: target }, null, 2));
    await fs.rename(temp, GOALS_FILE);
  });
  return getGoalProgress();
};

// This calendar month's sales against the goal, with a straight-line projection.
const getGoalProgress = async (now = new Date()) => {
  const { monthlyTarget } = await readGoals();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const totals = await prisma.order.aggregate({
    where: { createdAt: { gte: monthStart, lt: nextMonth }, status: { not: "CANCELLED" } },
    _sum: { grandTotal: true },
    _count: true,
  });
  const revenue = totals._sum.grandTotal ?? 0;
  const daysInMonth = Math.round((nextMonth - monthStart) / DAY);
  const daysElapsed = Math.min(Math.max((now - monthStart) / DAY, 0.5), daysInMonth);
  const projected = Math.round((revenue / daysElapsed) * daysInMonth);
  return {
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
    revenue,
    orders: totals._count,
    target: monthlyTarget,
    progress: monthlyTarget ? Math.round((revenue / monthlyTarget) * 1000) / 10 : null,
    projected,
    projectedProgress: monthlyTarget ? Math.round((projected / monthlyTarget) * 1000) / 10 : null,
    daysLeft: Math.max(Math.ceil((nextMonth - now) / DAY), 0),
    // What has to be sold per remaining day to reach the goal.
    neededPerDay:
      monthlyTarget && revenue < monthlyTarget
        ? Math.ceil((monthlyTarget - revenue) / Math.max((nextMonth - now) / DAY, 1))
        : 0,
  };
};

/* ---------------------------------------------------------------- Overview */

const getOverview = async (query = {}) => {
  const now = new Date();
  const range = resolveRange(query.range || "30d", now);
  const overdueBefore = new Date(now - OVERDUE_DAYS * DAY);

  const orderSelect = {
    id: true, status: true, grandTotal: true, createdAt: true, userId: true,
    payment: { select: { paymentMethod: true, paymentStatus: true } },
  };

  const [
    current, previous, items, prevItems, newCustomers, prevNewCustomers,
    openCounts, overdue, failedRefunds, codToCollect,
    stockVariants, recentOrders, recentCustomers, goal, totals, lastOrder,
  ] = await Promise.all([
    prisma.order.findMany({ where: { createdAt: { gte: range.from, lt: range.end } }, select: orderSelect }),
    prisma.order.findMany({ where: { createdAt: { gte: range.prevFrom, lt: range.prevEnd } }, select: { status: true, grandTotal: true, userId: true } }),
    prisma.orderItem.findMany({
      where: { order: { createdAt: { gte: range.from, lt: range.end }, status: { not: "CANCELLED" } } },
      select: {
        productId: true, productTitle: true, qty: true, totalPrice: true,
        product: { select: { category: { select: { id: true, name: true } } } },
      },
    }),
    prisma.orderItem.aggregate({
      where: { order: { createdAt: { gte: range.prevFrom, lt: range.prevEnd }, status: { not: "CANCELLED" } } },
      _sum: { qty: true },
    }),
    prisma.user.count({ where: { role: "CUSTOMER", createdAt: { gte: range.from, lt: range.end } } }),
    prisma.user.count({ where: { role: "CUSTOMER", createdAt: { gte: range.prevFrom, lt: range.prevEnd } } }),
    prisma.order.groupBy({ by: ["status"], where: { status: { in: OPEN_STATUSES } }, _count: true, _sum: { grandTotal: true } }),
    prisma.order.count({ where: { status: { in: ["PENDING", "PAID", "PROCESSING"] }, createdAt: { lt: overdueBefore } } }),
    countFailed(),
    prisma.order.aggregate({
      where: { status: "SHIPPED", payment: { paymentMethod: "COD", paymentStatus: "PENDING" } },
      _count: true,
      _sum: { grandTotal: true },
    }),
    prisma.productVariant.findMany({
      where: { deletedAt: null, isEnabled: true, qty: { lte: LOW_STOCK }, product: { deletedAt: null, isEnabled: true } },
      select: { id: true, sku: true, qty: true, productId: true, product: { select: { title: true } } },
      orderBy: [{ qty: "asc" }, { id: "asc" }],
    }),
    prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true, orderNumber: true, fullName: true, grandTotal: true, status: true, createdAt: true,
        city: true, payment: { select: { paymentMethod: true, paymentStatus: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.user.findMany({
      where: { role: "CUSTOMER" },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, firstName: true, lastName: true, email: true, photo: true, createdAt: true, isEnabled: true, _count: { select: { orders: true } } },
    }),
    getGoalProgress(now),
    Promise.all([
      prisma.user.count({ where: { role: "CUSTOMER" } }),
      prisma.product.count({ where: { deletedAt: null } }),
      prisma.returnRequest.count({ where: { status: { in: ["REQUESTED", "RECEIVED"] } } }),
    ]),
    prisma.order.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);

  /* KPIs */
  const sales = current.filter(isSale);
  const prevSales = previous.filter(isSale);
  const revenue = sum(sales, (o) => o.grandTotal);
  const prevRevenue = sum(prevSales, (o) => o.grandTotal);
  const aov = sales.length ? Math.round(revenue / sales.length) : 0;
  const prevAov = prevSales.length ? Math.round(prevRevenue / prevSales.length) : 0;
  const itemsSold = sum(items, (i) => i.qty);
  const prevItemsSold = prevItems._sum.qty ?? 0;
  const cancelled = current.length - sales.length;
  const prevCancelled = previous.length - prevSales.length;
  const kpi = (value, prev) => ({ value, previous: prev, change: change(value, prev) });

  /* Trend */
  const trend = emptyTrend(range);
  for (const order of sales) {
    const row = trend.get(bucketKey(order.createdAt, range.bucket));
    if (row) {
      row.revenue += order.grandTotal;
      row.orders += 1;
    }
  }

  /* Breakdowns */
  const statusBreakdown = ALL_STATUSES.map((status) => {
    const list = current.filter((o) => o.status === status);
    return { status, orders: list.length, value: sum(list, (o) => o.grandTotal) };
  });

  const methods = new Map();
  for (const order of sales) {
    const method = order.payment?.paymentMethod ?? "UNKNOWN";
    const row = methods.get(method) ?? { method, orders: 0, revenue: 0 };
    row.orders += 1;
    row.revenue += order.grandTotal;
    methods.set(method, row);
  }

  const products = new Map();
  const categories = new Map();
  for (const item of items) {
    const key = item.productId ?? `deleted:${item.productTitle}`;
    const p = products.get(key) ?? { productId: item.productId, title: item.productTitle, qty: 0, revenue: 0 };
    p.qty += item.qty;
    p.revenue += item.totalPrice;
    products.set(key, p);
    const category = item.product?.category;
    const cKey = category?.id ?? "none";
    const c = categories.get(cKey) ?? { categoryId: category?.id ?? null, name: category?.name ?? "Uncategorised", qty: 0, revenue: 0 };
    c.qty += item.qty;
    c.revenue += item.totalPrice;
    categories.set(cKey, c);
  }

  const buyers = new Set(sales.map((o) => o.userId));
  const open = Object.fromEntries(OPEN_STATUSES.map((s) => [s, { orders: 0, value: 0 }]));
  for (const row of openCounts) open[row.status] = { orders: row._count, value: row._sum.grandTotal ?? 0 };
  const outOfStock = stockVariants.filter((v) => v.qty <= 0);

  return {
    range: {
      key: range.key,
      label: range.label,
      bucket: range.bucket,
      from: range.from.toISOString(),
      to: range.end.toISOString(),
      previousFrom: range.prevFrom.toISOString(),
      previousTo: range.prevEnd.toISOString(),
    },
    generatedAt: now.toISOString(),
    kpis: {
      revenue: kpi(revenue, prevRevenue),
      orders: kpi(sales.length, prevSales.length),
      averageOrder: kpi(aov, prevAov),
      itemsSold: kpi(itemsSold, prevItemsSold),
      newCustomers: kpi(newCustomers, prevNewCustomers),
      cancelled: kpi(cancelled, prevCancelled),
      buyers: buyers.size,
    },
    trend: [...trend.values()],
    goal,
    // Work waiting on the team right now (not limited to the date range).
    attention: {
      toConfirm: open.PENDING,
      toPack: open.PAID,
      toShip: open.PROCESSING,
      inTransit: open.SHIPPED,
      overdue,
      overdueDays: OVERDUE_DAYS,
      failedRefunds,
      returns: totals[2],
      codToCollect: { orders: codToCollect._count, value: codToCollect._sum.grandTotal ?? 0 },
      outOfStock: outOfStock.length,
      lowStock: stockVariants.length - outOfStock.length,
      lowStockLevel: LOW_STOCK,
    },
    statusBreakdown,
    paymentMethods: [...methods.values()].sort((a, b) => b.revenue - a.revenue),
    topProducts: [...products.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5),
    topCategories: [...categories.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5),
    stockAlerts: stockVariants.slice(0, 8).map((v) => ({
      variantId: v.id, productId: v.productId, title: v.product.title, sku: v.sku, qty: v.qty,
    })),
    recentOrders: recentOrders.map(({ _count, payment, ...order }) => ({
      ...order,
      items: _count.items,
      paymentMethod: payment?.paymentMethod ?? null,
      paymentStatus: payment?.paymentStatus ?? null,
    })),
    recentCustomers: recentCustomers.map(({ _count, ...user }) => ({ ...user, photo: buildMediaUrl(user.photo), orders: _count.orders })),
    totals: { customers: totals[0], products: totals[1] },
    lastOrderAt: lastOrder?.createdAt ?? null,
  };
};

module.exports = { getOverview, getGoalProgress, saveGoals, RANGES: Object.keys(RANGES) };
