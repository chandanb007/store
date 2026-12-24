const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");
const { pageNumber, pageSizeNumber } = require("../helpers/queryNumbers.js");
const { buildMediaUrl } = require("../helpers/urlHelper.js");
const pictures = require("./pictureService.js");

// Never send the password hash.
const USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  mobile: true,
  role: true,
  photo: true,
  isEnabled: true,
  createdAt: true,
  updatedAt: true,
};

const SORTS = ["newest", "oldest", "name", "spent", "orders", "lastOrder"];
const ROLES = ["CUSTOMER", "STAFF", "ADMIN"];
// Cancelled orders don't count towards what a customer spent.
const COUNTED_ORDER = { status: { not: "CANCELLED" } };

const fullName = (user) => [user.firstName, user.lastName].filter(Boolean).join(" ");

// Order totals per user: { userId: { orders, spent, lastOrderAt } }
const orderStatsByUser = async (userIds) => {
  const rows = await prisma.order.groupBy({
    by: ["userId"],
    where: { ...COUNTED_ORDER, ...(userIds ? { userId: { in: userIds } } : {}) },
    _count: { _all: true },
    _sum: { grandTotal: true },
    _max: { createdAt: true },
  });
  return new Map(
    rows.map((row) => [
      row.userId,
      {
        orders: row._count._all,
        spent: row._sum.grandTotal ?? 0,
        lastOrderAt: row._max.createdAt,
      },
    ]),
  );
};

const EMPTY_STATS = { orders: 0, spent: 0, lastOrderAt: null };

// Every word must match a name, the email or the mobile.
const matching = (search) =>
  search.split(/\s+/).map((word) => ({
    OR: [
      { firstName: { contains: word } },
      { lastName: { contains: word } },
      { email: { contains: word } },
      { mobile: { contains: word } },
    ],
  }));

// The first few matches, with just enough to tell them apart.
const findCustomers = async (query = {}) => {
  const search = String(query.search ?? "").trim();
  if (search.length < 2) return [];
  const users = await prisma.user.findMany({
    where: { role: "CUSTOMER", AND: matching(search) },
    select: { id: true, firstName: true, lastName: true, email: true },
    orderBy: { id: "desc" },
    take: 8,
  });
  return users.map((user) => ({ id: user.id, name: fullName(user), email: user.email }));
};

/*
 * Customer list with order stats, filters, sorting and paging.
 * Sorting by spend or orders needs the stats of every match, so the
 * matching users are sorted in memory (fine for a store's customer count).
 */
const getCustomers = async (query = {}, viewer) => {
  const page = pageNumber(query.page);
  const pageSize = pageSizeNumber(query.pageSize, 10);
  const sort = SORTS.includes(query.sort) ? query.sort : "newest";

  const where = {};
  // Customers by default; "ALL" shows the team too. Staff only see customers.
  if (viewer?.role !== "ADMIN") {
    where.role = "CUSTOMER";
  } else if (query.role === "ALL") {
    // no role filter
  } else if (query.role) {
    if (!ROLES.includes(query.role)) {
      throw new AppError("Unknown role.", 400);
    }
    where.role = query.role;
  } else {
    where.role = "CUSTOMER";
  }
  if (query.status === "active") where.isEnabled = true;
  else if (query.status === "blocked") where.isEnabled = false;
  else if (query.status) throw new AppError("Unknown status.", 400);

  const search = String(query.search ?? "").trim();
  if (search) where.AND = matching(search);
  const from = query.from ? new Date(query.from) : null;
  const to = query.to ? new Date(query.to) : null;
  if ((from && !Number.isNaN(from.getTime())) || (to && !Number.isNaN(to.getTime()))) {
    where.createdAt = {};
    if (from && !Number.isNaN(from.getTime())) where.createdAt.gte = from;
    if (to && !Number.isNaN(to.getTime())) {
      to.setDate(to.getDate() + 1); // the "to" day is included
      where.createdAt.lt = to;
    }
  }

  const users = await prisma.user.findMany({ where, select: USER_SELECT });
  const stats = await orderStatsByUser(users.map((user) => user.id));
  let rows = users.map((user) => ({
    ...user,
    photo: buildMediaUrl(user.photo),
    name: fullName(user),
    ...(stats.get(user.id) ?? EMPTY_STATS),
  }));

  if (query.orders === "with") rows = rows.filter((row) => row.orders > 0);
  else if (query.orders === "without") rows = rows.filter((row) => row.orders === 0);

  const byDate = (a, b) => new Date(a ?? 0) - new Date(b ?? 0);
  const sorters = {
    newest: (a, b) => byDate(b.createdAt, a.createdAt),
    oldest: (a, b) => byDate(a.createdAt, b.createdAt),
    name: (a, b) => a.name.localeCompare(b.name),
    spent: (a, b) => b.spent - a.spent,
    orders: (a, b) => b.orders - a.orders,
    lastOrder: (a, b) => byDate(b.lastOrderAt, a.lastOrderAt),
  };
  rows.sort((a, b) => sorters[sort](a, b) || b.id - a.id);

  const totalRecords = rows.length;
  return {
    customers: rows.slice((page - 1) * pageSize, page * pageSize),
    summary: await getSummary(),
    pagination: {
      page,
      pageSize,
      totalRecords,
      totalPages: Math.max(Math.ceil(totalRecords / pageSize), 1),
    },
  };
};

// Cards at the top of the page (customers only, ignoring filters).
const getSummary = async () => {
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const customer = { role: "CUSTOMER" };
  const [total, blocked, newThisMonth, buyers, revenue] = await prisma.$transaction([
    prisma.user.count({ where: customer }),
    prisma.user.count({ where: { ...customer, isEnabled: false } }),
    prisma.user.count({ where: { ...customer, createdAt: { gte: monthStart } } }),
    prisma.user.count({ where: { ...customer, orders: { some: COUNTED_ORDER } } }),
    prisma.order.aggregate({
      where: { ...COUNTED_ORDER, user: customer },
      _sum: { grandTotal: true },
    }),
  ]);
  return {
    total,
    active: total - blocked,
    blocked,
    newThisMonth,
    withOrders: buyers,
    revenue: revenue._sum.grandTotal ?? 0,
  };
};

// Accounts of the team are the owner's business only.
const visibleTo = (viewer, user) => viewer?.role === "ADMIN" || user.role === "CUSTOMER";

const checkVisible = async (id, viewer) => {
  const user = await prisma.user.findUnique({ where: { id: Number(id) }, select: { role: true } });
  if (!user || !visibleTo(viewer, user)) throw new AppError("Customer not found.", 404);
};

const variantSummary = (variant) =>
  variant
    ? {
        id: variant.id,
        sku: variant.sku,
        price: variant.price,
        discountedPrice: variant.discountedPrice,
        qty: variant.qty,
        isEnabled: variant.isEnabled,
        deletedAt: variant.deletedAt,
        productId: variant.product?.id,
        productTitle: variant.product?.title,
        attributes: (variant.variantValues ?? []).map(
          (v) => `${v.value?.variantType?.name}: ${v.value?.value}`,
        ),
        image: variant.productMedia?.[0]?.media
          ? buildMediaUrl(variant.productMedia[0].media.storageKey)
          : null,
      }
    : null;

const VARIANT_INCLUDE = {
  product: { select: { id: true, title: true } },
  variantValues: { include: { value: { include: { variantType: true } } } },
  productMedia: { take: 1, include: { media: { select: { storageKey: true } } } },
};

/*
 * One customer: profile, stats, addresses, orders, cart, wishlist,
 * coupons and an activity log built from what the store records.
 */
const getCustomer = async (id, viewer) => {
  const userId = Number(id);
  if (!Number.isInteger(userId)) {
    throw new AppError("Customer not found.", 404);
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...USER_SELECT,
      addresses: { orderBy: { createdAt: "desc" } },
      orders: {
        orderBy: { createdAt: "desc" },
        include: {
          items: { select: { id: true, qty: true, productTitle: true, variantSku: true } },
          payment: { select: { paymentMethod: true, paymentStatus: true } },
          orderStatusHistory: { orderBy: { createdAt: "asc" } },
        },
      },
      carts: {
        include: {
          coupon: { select: { code: true } },
          items: { include: { variant: { include: VARIANT_INCLUDE } } },
        },
      },
      wishList: {
        include: {
          items: {
            orderBy: { createdAt: "desc" },
            include: { variant: { include: VARIANT_INCLUDE } },
          },
        },
      },
      couponUsages: {
        orderBy: { usedAt: "desc" },
        include: {
          coupon: { select: { code: true, name: true } },
          order: { select: { id: true, orderNumber: true } },
        },
      },
      couponAssignments: {
        include: { coupon: { select: { code: true, name: true } } },
      },
    },
  });
  if (!user || !visibleTo(viewer, user)) {
    throw new AppError("Customer not found.", 404);
  }

  const counted = user.orders.filter((order) => order.status !== "CANCELLED");
  const spent = counted.reduce((sum, order) => sum + order.grandTotal, 0);
  const statusCounts = {};
  for (const order of user.orders) {
    statusCounts[order.status] = (statusCounts[order.status] ?? 0) + 1;
  }

  const cart = user.carts[0];
  const cartItems = (cart?.items ?? []).map((item) => ({
    id: item.id,
    qty: item.qty,
    variant: variantSummary(item.variant),
  }));

  // Activity log, newest first
  const activity = [
    { type: "ACCOUNT", at: user.createdAt, title: "Account created", detail: user.email },
    ...user.addresses.map((address) => ({
      type: "ADDRESS",
      at: address.createdAt,
      title: address.deletedAt ? "Address added (since removed)" : "Address added",
      detail: [address.label || address.type, address.city, address.postalCode].filter(Boolean).join(" • "),
    })),
    ...user.addresses
      .filter((address) => address.deletedAt)
      .map((address) => ({
        type: "ADDRESS",
        at: address.deletedAt,
        title: "Address removed",
        detail: [address.label || address.type, address.city].filter(Boolean).join(" • "),
      })),
    ...user.orders.flatMap((order) => {
      const placed = {
        type: "ORDER",
        at: order.createdAt,
        title: `Placed order ${order.orderNumber ?? `#${order.id}`}`,
        detail: `₹${order.grandTotal.toLocaleString("en-IN")} • ${order.items.length} item${order.items.length === 1 ? "" : "s"} • ${order.payment?.paymentMethod ?? "-"}`,
        orderId: order.id,
      };
      // "Order placed" history rows repeat the entry above.
      const changes = order.orderStatusHistory
        .filter((entry) => entry.remarks !== "Order placed")
        .map((entry) => ({
          type: entry.status === "CANCELLED" ? "CANCEL" : "STATUS",
          at: entry.createdAt,
          title: `Order ${order.orderNumber ?? `#${order.id}`} → ${entry.status}`,
          detail: entry.remarks,
          orderId: order.id,
        }));
      return [placed, ...changes];
    }),
    ...user.couponUsages.map((usage) => ({
      type: "COUPON",
      at: usage.usedAt,
      title: `Used coupon ${usage.coupon.code}`,
      detail: usage.order?.orderNumber ? `on ${usage.order.orderNumber}` : null,
      orderId: usage.order?.id,
    })),
    ...(user.wishList?.items ?? []).map((item) => ({
      type: "WISHLIST",
      at: item.createdAt,
      title: "Added to wishlist",
      detail: [item.variant?.product?.title, item.variant?.sku].filter(Boolean).join(" • "),
    })),
  ]
    .filter((entry) => entry.at)
    .sort((a, b) => new Date(b.at) - new Date(a.at));

  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    name: fullName(user),
    email: user.email,
    mobile: user.mobile,
    photo: buildMediaUrl(user.photo),
    role: user.role,
    isEnabled: user.isEnabled,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    stats: {
      orders: counted.length,
      allOrders: user.orders.length,
      spent,
      averageOrder: counted.length ? Math.round(spent / counted.length) : 0,
      lastOrderAt: counted[0]?.createdAt ?? null,
      statusCounts,
      cartItems: cartItems.reduce((sum, item) => sum + item.qty, 0),
      cartValue: cartItems.reduce(
        (sum, item) => sum + item.qty * (item.variant?.discountedPrice ?? item.variant?.price ?? 0),
        0,
      ),
      wishlistItems: user.wishList?.items.length ?? 0,
    },
    addresses: user.addresses.filter((address) => !address.deletedAt),
    orders: user.orders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      grandTotal: order.grandTotal,
      createdAt: order.createdAt,
      itemCount: order.items.reduce((sum, item) => sum + item.qty, 0),
      payment: order.payment,
      city: order.city,
    })),
    cart: { couponCode: cart?.coupon?.code ?? null, items: cartItems },
    wishlist: (user.wishList?.items ?? []).map((item) => ({
      id: item.id,
      addedAt: item.createdAt,
      variant: variantSummary(item.variant),
    })),
    coupons: {
      used: user.couponUsages.map((usage) => ({
        id: usage.id,
        code: usage.coupon.code,
        name: usage.coupon.name,
        usedAt: usage.usedAt,
        orderNumber: usage.order?.orderNumber,
      })),
      assigned: user.couponAssignments.map((assignment) => ({
        id: assignment.id,
        code: assignment.coupon.code,
        name: assignment.coupon.name,
      })),
    },
    activity,
  };
};

// Block or unblock an account. Blocked users can't sign in, and their
// existing sessions stop working (see middleware/auth.js).
const setCustomerStatus = async (id, isEnabled, viewer) => {
  if (typeof isEnabled !== "boolean") {
    throw new AppError("isEnabled must be true or false.", 400);
  }
  const userId = Number(id);
  if (userId === Number(viewer.userId)) {
    throw new AppError("You can't block your own account.", 400);
  }
  await checkVisible(userId, viewer);
  const user = await prisma.user.update({ where: { id: userId }, data: { isEnabled }, select: USER_SELECT });
  return { ...user, photo: buildMediaUrl(user.photo) };
};

// A photo added or taken away by the store: the owner for anyone, staff for customers.
const setPhoto = async (id, file, viewer) => {
  await checkVisible(id, viewer);
  return { photo: buildMediaUrl(await pictures.setPersonPhoto(id, file)) };
};
const removePhoto = async (id, viewer) => {
  await checkVisible(id, viewer);
  await pictures.removePersonPhoto(id);
  return { photo: null };
};

module.exports = { findCustomers, getCustomers, getCustomer, setCustomerStatus, setPhoto, removePhoto };
