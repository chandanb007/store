const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");
const { pageNumber, pageSizeNumber } = require("../helpers/queryNumbers.js");

const TYPES = ["PERCENTAGE", "FIXED", "FREE_SHIPPING"];
const STATES = ["active", "scheduled", "expired", "usedup", "disabled"];

// Once an order has used a coupon, what it gives is fixed, so past orders keep
// matching it. Its wording, limits, end date and customers can still change.
const EDITABLE_AFTER_USE = [
  "name", "description", "isEnabled", "endDate", "usageLimit", "usagePerUser", "userIds",
];

const couponState = (coupon, now = new Date()) => {
  if (!coupon.isEnabled) return "disabled";
  if (now > coupon.endDate) return "expired";
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) return "usedup";
  if (now < coupon.startDate) return "scheduled";
  return "active";
};

const findCoupon = async (db, id) => {
  const coupon = await db.coupon.findUnique({ where: { id: Number(id) } });
  if (!coupon) throw new AppError("Coupon does not exist.", 404);
  return coupon;
};

const isUsed = async (db, coupon) =>
  coupon.usedCount > 0 || (await db.couponUsage.count({ where: { couponId: coupon.id } })) > 0;

const requireFreeCode = async (db, code, ownId = null) => {
  const taken = await db.coupon.findUnique({ where: { code }, select: { id: true } });
  if (taken && taken.id !== ownId) throw new AppError(`The code ${code} is already used by another coupon.`, 400);
};

const requireUsers = async (db, userIds) => {
  const found = await db.user.count({ where: { id: { in: userIds } } });
  if (found !== userIds.length) throw new AppError("One or more customers do not exist.", 400);
};

// Rules that need the whole coupon, not just the fields being changed.
const checkTerms = (coupon) => {
  if (coupon.discountType !== "FREE_SHIPPING" && coupon.discountValue < 1) {
    throw new AppError("The discount must be at least 1.", 400);
  }
  if (coupon.discountType === "PERCENTAGE" && coupon.discountValue > 100) {
    throw new AppError("A percentage discount can't be more than 100.", 400);
  }
  if (new Date(coupon.endDate) <= new Date(coupon.startDate)) {
    throw new AppError("The end date must be after the start date.", 400);
  }
};

const addCoupon = async ({ userIds = [], ...data }) =>
  prisma.$transaction(async (tx) => {
    await requireFreeCode(tx, data.code);
    await requireUsers(tx, userIds);
    checkTerms(data);
    return tx.coupon.create({
      data: { ...data, assignments: { create: userIds.map((userId) => ({ userId })) } },
    });
  });

// Adds customers to the coupon; those who already have it are left as they are.
const assignCouponToUsers = async (id, userIds) =>
  prisma.$transaction(async (tx) => {
    const coupon = await findCoupon(tx, id);
    await requireUsers(tx, userIds);
    const existing = await tx.couponAssignment.findMany({
      where: { couponId: coupon.id, userId: { in: userIds } },
      select: { userId: true },
    });
    const assigned = new Set(existing.map((row) => row.userId));
    await tx.couponAssignment.createMany({
      data: userIds.filter((userId) => !assigned.has(userId)).map((userId) => ({ couponId: coupon.id, userId })),
    });
    return true;
  });

// One coupon with the customers it is limited to (none = everyone can use it).
const getCouponById = async (id) => {
  const coupon = await findCoupon(prisma, id);
  const assignments = await prisma.couponAssignment.findMany({
    where: { couponId: coupon.id },
    orderBy: { id: "asc" },
    select: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
  });
  return {
    ...coupon,
    state: couponState(coupon),
    isUsed: await isUsed(prisma, coupon),
    customers: assignments.map(({ user }) => ({
      id: user.id,
      name: [user.firstName, user.lastName].filter(Boolean).join(" "),
      email: user.email,
    })),
  };
};

// The state depends on the clock and on two columns together, so it is worked
// out here rather than in the query (fine for a store's number of coupons).
const getCoupons = async (query = {}) => {
  if (query.state && !STATES.includes(query.state)) throw new AppError("Unknown status.", 400);
  if (query.type && !TYPES.includes(query.type)) throw new AppError("Unknown discount type.", 400);
  const pageSize = pageSizeNumber(query.pageSize, 10);
  const search = String(query.search ?? "").trim().toLowerCase();

  const now = new Date();
  const all = (await prisma.coupon.findMany({
    orderBy: { id: "desc" },
    include: { _count: { select: { assignments: true, usages: true } } },
  })).map(({ _count, ...coupon }) => ({
    ...coupon,
    state: couponState(coupon, now),
    customerCount: _count.assignments,
    isUsed: coupon.usedCount > 0 || _count.usages > 0,
  }));

  const summary = { total: all.length, ...Object.fromEntries(STATES.map((state) => [state, 0])) };
  for (const coupon of all) summary[coupon.state] += 1;

  const rows = all.filter((coupon) =>
    (!query.state || coupon.state === query.state) &&
    (!query.type || coupon.discountType === query.type) &&
    (!search || [coupon.code, coupon.name, coupon.description ?? ""].some((text) => text.toLowerCase().includes(search))));
  const totalPages = Math.max(Math.ceil(rows.length / pageSize), 1);
  const page = Math.min(pageNumber(query.page), totalPages);
  const shown = rows.slice((page - 1) * pageSize, page * pageSize);

  // What each coupon on this page has taken off, and the sales it came with.
  const totals = await prisma.order.groupBy({
    by: ["couponCode"],
    where: { couponCode: { in: shown.map((coupon) => coupon.code) }, status: { not: "CANCELLED" } },
    _sum: { discount: true, grandTotal: true },
  });
  const byCode = new Map(totals.map((row) => [row.couponCode, row._sum]));

  return {
    coupons: shown.map((coupon) => ({
      ...coupon,
      discountGiven: byCode.get(coupon.code)?.discount ?? 0,
      sales: byCode.get(coupon.code)?.grandTotal ?? 0,
    })),
    summary,
    pagination: { page, pageSize, totalRecords: rows.length, totalPages },
  };
};

const sameValue = (a, b) =>
  a instanceof Date || b instanceof Date ? new Date(a).getTime() === new Date(b).getTime() : (a ?? null) === (b ?? null);

// couponData has been checked by validators/couponSchema.js.
const updateCoupon = async (id, couponData) =>
  prisma.$transaction(async (tx) => {
    const coupon = await findCoupon(tx, id);
    const { userIds, ...fields } = couponData;

    const changed = Object.fromEntries(Object.entries(fields).filter(([field, value]) => !sameValue(value, coupon[field])));
    if (await isUsed(tx, coupon)) {
      const locked = Object.keys(changed).filter((field) => !EDITABLE_AFTER_USE.includes(field));
      if (locked.length) {
        throw new AppError("This coupon has been used, so its code, discount, minimum order and start date can't change. Create a new coupon instead.", 400);
      }
    }
    if (changed.code) await requireFreeCode(tx, changed.code, coupon.id);
    checkTerms({ ...coupon, ...changed });
    if (changed.usageLimit != null && changed.usageLimit < coupon.usedCount) {
      throw new AppError(`This coupon has already been used ${coupon.usedCount} times, so the limit can't be lower than that.`, 400);
    }

    if (Object.keys(changed).length) await tx.coupon.update({ where: { id: coupon.id }, data: changed });
    if (userIds) {
      await requireUsers(tx, userIds);
      await tx.couponAssignment.deleteMany({ where: { couponId: coupon.id, userId: { notIn: userIds } } });
      const kept = await tx.couponAssignment.findMany({ where: { couponId: coupon.id }, select: { userId: true } });
      const keptIds = new Set(kept.map((row) => row.userId));
      await tx.couponAssignment.createMany({
        data: userIds.filter((userId) => !keptIds.has(userId)).map((userId) => ({ couponId: coupon.id, userId })),
      });
    }
    return true;
  });

const enableOrDisableCoupon = async (id, { isEnabled }) => {
  const coupon = await findCoupon(prisma, id);
  return prisma.coupon.update({ where: { id: coupon.id }, data: { isEnabled } });
};

// Only a coupon nobody has used: reports and past orders still refer to the others.
const deleteCoupon = async (id) =>
  prisma.$transaction(async (tx) => {
    const coupon = await findCoupon(tx, id);
    if (await isUsed(tx, coupon)) {
      throw new AppError("This coupon has been used, so it can't be deleted. Switch it off instead.", 400);
    }
    await tx.coupon.delete({ where: { id: coupon.id } });
    return true;
  });

module.exports = {
  addCoupon,
  assignCouponToUsers,
  getCouponById,
  getCoupons,
  updateCoupon,
  enableOrDisableCoupon,
  deleteCoupon,
};
