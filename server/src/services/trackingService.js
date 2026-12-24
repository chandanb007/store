const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError");
const { can } = require("../helpers/permissions");
const { buildMediaUrl } = require("../helpers/urlHelper.js");

const STEPS = [
  ["PENDING", "Order placed"],
  ["PAID", "Confirmed"],
  ["PROCESSING", "Packed"],
  ["SHIPPED", "Shipped"],
  ["DELIVERED", "Delivered"],
];

// What the tracking page shows. Anyone holding the invoice can open it, so it
// leaves out the name, phone, street address and staff remarks.
// `viewer` is null for a link with a valid code, else the signed-in user.
const getTracking = async (orderNumber, viewer) => {
  const order = await prisma.order.findFirst({
    where: {
      orderNumber: String(orderNumber),
      ...(viewer && !can(viewer, "orders") ? { userId: Number(viewer.userId) } : {}),
    },
    select: {
      orderNumber: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      city: true,
      state: true,
      grandTotal: true,
      payment: { select: { paymentMethod: true, paymentStatus: true } },
      orderStatusHistory: { select: { status: true, createdAt: true }, orderBy: { id: "asc" } },
      items: {
        select: {
          id: true,
          productTitle: true,
          qty: true,
          variant: {
            select: {
              variantValues: { select: { value: { select: { value: true } } } },
              productMedia: { select: { media: { select: { storageKey: true } } }, take: 1 },
            },
          },
        },
      },
    },
  });
  if (!order) {
    throw new AppError("We couldn't find that order. Check the link or order number.", 404);
  }

  // The first time each status was reached (edits can repeat a status).
  const reachedAt = {};
  for (const entry of order.orderStatusHistory) reachedAt[entry.status] ??= entry.createdAt;
  reachedAt.PENDING = order.createdAt;

  const cancelled = order.status === "CANCELLED";
  const position = STEPS.findIndex(([status]) => status === order.status);
  let steps = STEPS.map(([status, label], index) => ({
    status,
    label,
    done: cancelled ? Boolean(reachedAt[status]) : index <= position,
    at: (cancelled || index <= position) ? reachedAt[status] ?? null : null,
  }));
  if (cancelled) {
    steps = steps.filter((step) => step.done);
    steps.push({ status: "CANCELLED", label: "Cancelled", done: true, at: reachedAt.CANCELLED ?? order.updatedAt });
  }

  const paid = order.payment?.paymentStatus === "SUCCESS";
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    placedAt: order.createdAt,
    destination: [order.city, order.state].filter(Boolean).join(", "),
    payOnDelivery:
      !paid && !cancelled && order.status !== "DELIVERED" && order.payment?.paymentMethod === "COD" ? order.grandTotal : 0,
    steps,
    items: order.items.map((item) => ({
      id: item.id,
      title: item.productTitle,
      qty: item.qty,
      options: (item.variant?.variantValues ?? []).map((v) => v.value.value).join(" / "),
      image: buildMediaUrl(item.variant?.productMedia[0]?.media?.storageKey),
    })),
  };
};

module.exports = { getTracking };
