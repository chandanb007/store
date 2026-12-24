const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError");
const { can } = require("../helpers/permissions");
const { issueInvoice } = require("../helpers/invoiceNumbers");
const { generateInvoice } = require("../helpers/invoice/invoiceGenerator.js");

const INVOICE_INCLUDE = {
  items: {
    include: {
      variant: {
        include: {
          variantValues: {
            include: { value: { include: { variantType: true } } },
          },
        },
      },
    },
  },
  payment: true,
  user: { select: { email: true } },
};

const invoiceReady = (order) => !order.sellerGstin || ["SHIPPED", "DELIVERED"].includes(order.status);

// Customers get invoices for their own orders, the owner and orders staff for any. The invoice number and date
// are set on the first download and kept, so every copy matches.
const getInvoice = async (orderId, user) => {
  const id = Number(orderId);
  if (!Number.isInteger(id)) {
    throw new AppError("Order not found.", 404);
  }
  const order = await prisma.order.findFirst({
    where: { id, ...(can(user, "orders") ? {} : { userId: Number(user.userId) }) },
    select: { id: true, status: true, invoiceNumber: true, sellerGstin: true },
  });
  if (!order) {
    throw new AppError("Order not found.", 404);
  }
  if (order.status === "CANCELLED") {
    throw new AppError("Cancelled orders don't have an invoice.", 400);
  }
  // A GST invoice can't change once it has a number, so it's made when the order ships.
  if (!invoiceReady(order)) {
    throw new AppError("The invoice will be ready when the order ships.", 400);
  }
  if (!order.invoiceNumber) await prisma.$transaction((tx) => issueInvoice(tx, order));
  const fullOrder = await prisma.order.findUnique({
    where: { id: order.id },
    include: INVOICE_INCLUDE,
  });
  return {
    pdf: await generateInvoice(fullOrder),
    invoiceNumber: fullOrder.invoiceNumber,
  };
};

/** The credit note of a refunded return, for a GST order. */
const getCreditNote = async (returnId, user) => {
  const request = await prisma.returnRequest.findFirst({
    where: { id: Number(returnId), creditNoteNumber: { not: null }, ...(can(user, "orders") ? {} : { order: { userId: Number(user.userId) } }) },
    include: { items: { orderBy: { id: "asc" } }, order: { include: INVOICE_INCLUDE } },
  });
  if (!request) throw new AppError("Credit note not found.", 404);
  return { pdf: await generateInvoice(request.order, request), number: request.creditNoteNumber };
};

module.exports = {
  getInvoice,
  getCreditNote,
  invoiceReady,
};
