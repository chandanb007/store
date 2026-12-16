const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError");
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

// Customers get invoices for their own orders, admins for any. The invoice number and date
// are set on the first download and kept, so every copy matches.
const getInvoice = async (orderId, user) => {
  const id = Number(orderId);
  if (!Number.isInteger(id)) {
    throw new AppError("Order not found.", 404);
  }
  const order = await prisma.order.findFirst({
    where: { id, ...(user.role === "ADMIN" ? {} : { userId: Number(user.userId) }) },
    select: { id: true, status: true, invoiceNumber: true },
  });
  if (!order) {
    throw new AppError("Order not found.", 404);
  }
  if (order.status === "CANCELLED") {
    throw new AppError("Cancelled orders don't have an invoice.", 400);
  }
  if (!order.invoiceNumber) {
    await prisma.order.updateMany({
      where: { id: order.id, invoiceNumber: null },
      data: { invoiceNumber: `INV${String(order.id).padStart(8, "0")}`, invoiceDate: new Date() },
    });
  }
  const fullOrder = await prisma.order.findUnique({
    where: { id: order.id },
    include: INVOICE_INCLUDE,
  });
  return {
    pdf: await generateInvoice(fullOrder),
    invoiceNumber: fullOrder.invoiceNumber,
  };
};

module.exports = {
  getInvoice,
};
