const prisma = require("../config/prisma.js");
const { buildMediaUrl } = require("../helpers/urlHelper.js");
const AppError = require("../utils/appError.js");

const { pageNumber, pageSizeNumber } = require("../helpers/queryNumbers.js");

const VISIBLE = { isHidden: false };

const toId = (value, message) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError(message, 404);
  return id;
};
const productIdOf = (value) => toId(value, "Product not found.");

const paging = (query, defaultSize) => {
  const page = pageNumber(query.page);
  const pageSize = pageSizeNumber(query.pageSize, defaultSize, 50);
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
};

const average = (value) => (value == null ? null : Math.round(value * 10) / 10);

// { productId: { rating, reviewCount } } for product lists and pages.
const getRatings = async (productIds) => {
  const rows = await prisma.review.groupBy({
    by: ["productId"],
    where: { ...VISIBLE, productId: { in: productIds } },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return Object.fromEntries(
    rows.map((row) => [row.productId, { rating: average(row._avg.rating), reviewCount: row._count._all }]),
  );
};

const getSummary = async (where) => {
  const rows = await prisma.review.groupBy({ by: ["rating"], where, _count: { _all: true } });
  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const row of rows) breakdown[row.rating] = row._count._all;
  const count = rows.reduce((sum, row) => sum + row._count._all, 0);
  const total = rows.reduce((sum, row) => sum + row.rating * row._count._all, 0);
  return { rating: count ? average(total / count) : null, reviewCount: count, breakdown };
};

// Other shoppers see a first name and initial only: "Asha K."
const publicName = ({ firstName, lastName }) =>
  [firstName, lastName?.trim() ? `${lastName.trim()[0].toUpperCase()}.` : ""].filter(Boolean).join(" ");

const ownReview = ({ id, rating, comment, isHidden, createdAt, updatedAt }) => ({
  id, rating, comment, isHidden, createdAt, updatedAt,
});

const getProductReviews = async (productIdParam, query = {}) => {
  const productId = productIdOf(productIdParam);
  const { page, pageSize, skip, take } = paging(query, 5);
  const where = { ...VISIBLE, productId };
  const [summary, reviews] = await Promise.all([
    getSummary(where),
    prisma.review.findMany({
      where,
      include: { user: { select: { firstName: true, lastName: true, photo: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take,
    }),
  ]);
  return {
    summary,
    reviews: reviews.map(({ id, rating, comment, createdAt, user }) => ({
      id, rating, comment, createdAt, author: publicName(user), photo: buildMediaUrl(user.photo),
    })),
    pagination: { page, pageSize, hasNextPage: skip + reviews.length < summary.reviewCount },
  };
};

// The latest written reviews of products on sale, for the home page.
const getRecent = async () => {
  const reviews = await prisma.review.findMany({
    where: {
      ...VISIBLE,
      comment: { not: null },
      product: { isEnabled: true, deletedAt: null, category: { isEnabled: true, deletedAt: null } },
    },
    include: { user: { select: { firstName: true, lastName: true, photo: true } }, product: { select: { id: true, title: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 3,
  });
  return reviews.map(({ id, rating, comment, createdAt, user, product }) => ({
    id, rating, comment, createdAt, product, author: publicName(user), photo: buildMediaUrl(user.photo),
  }));
};

const hasReceived = async (userId, productId) =>
  Boolean(
    await prisma.orderItem.findFirst({
      where: { productId, order: { userId, status: "DELIVERED" } },
      select: { id: true },
    }),
  );

// The shopper's own review, and whether they may write one.
const getMine = async (userId, productIdParam) => {
  const productId = productIdOf(productIdParam);
  const review = await prisma.review.findUnique({ where: { productId_userId: { productId, userId } } });
  return {
    review: review ? ownReview(review) : null,
    canReview: Boolean(review) || (await hasReceived(userId, productId)),
  };
};

// Writes the shopper's review, or replaces it. Hidden reviews stay hidden.
const saveMine = async (userId, productIdParam, { rating, comment }) => {
  const productId = productIdOf(productIdParam);
  const { canReview } = await getMine(userId, productId);
  if (!canReview) {
    throw new AppError("You can review this product once an order for it has been delivered.", 403);
  }
  const data = { rating, comment: comment || null };
  return ownReview(
    await prisma.review.upsert({
      where: { productId_userId: { productId, userId } },
      update: data,
      create: { ...data, productId, userId },
    }),
  );
};

// A review hidden by the store can't be deleted and written again to show it.
const deleteMine = async (userId, productIdParam) => {
  const productId = productIdOf(productIdParam);
  const { review } = await getMine(userId, productId);
  if (review?.isHidden) {
    throw new AppError("This review was hidden by the store and can't be deleted.", 400);
  }
  await prisma.review.deleteMany({ where: { productId, userId, isHidden: false } });
};

// Admin: every review, hidden ones included.
const getReviews = async (query = {}) => {
  const { page, pageSize, skip, take } = paging(query, 10);
  const where = {};
  if (["1", "2", "3", "4", "5"].includes(String(query.rating))) where.rating = Number(query.rating);
  if (query.status === "hidden") where.isHidden = true;
  if (query.status === "visible") where.isHidden = false;
  const search = String(query.search ?? "").trim();
  if (search) {
    where.OR = [
      { comment: { contains: search } },
      { product: { title: { contains: search } } },
      { user: { firstName: { contains: search } } },
      { user: { lastName: { contains: search } } },
      { user: { email: { contains: search } } },
    ];
  }
  const [total, reviews, visible, hidden] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      include: {
        product: { select: { id: true, title: true } },
        user: { select: { id: true, firstName: true, lastName: true, email: true, photo: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take,
    }),
    getSummary(VISIBLE),
    prisma.review.count({ where: { isHidden: true } }),
  ]);
  return {
    summary: { ...visible, hidden },
    reviews: reviews.map(({ user, product, ...review }) => ({
      ...ownReview(review),
      product,
      customer: { id: user.id, name: [user.firstName, user.lastName].filter(Boolean).join(" "), email: user.email, photo: buildMediaUrl(user.photo) },
    })),
    pagination: { page, pageSize, totalRecords: total, totalPages: Math.max(Math.ceil(total / pageSize), 1) },
  };
};

const setHidden = async (reviewId, isHidden) => {
  const id = toId(reviewId, "Review not found.");
  const { count } = await prisma.review.updateMany({ where: { id }, data: { isHidden } });
  if (!count) throw new AppError("Review not found.", 404);
  return { id, isHidden };
};

module.exports = { getRatings, getRecent, getProductReviews, getMine, saveMine, deleteMine, getReviews, setHidden };
