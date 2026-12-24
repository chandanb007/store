/*
 * GST needs invoice and credit note numbers that follow each other within a
 * financial year (April to March): G2627-000001, C2627-000001.
 */
const yearOf = (date) => {
  const india = new Date(date.getTime() + 5.5 * 3600000);
  const start = india.getUTCFullYear() - (india.getUTCMonth() < 3 ? 1 : 0);
  return `${String(start).slice(2)}${String(start + 1).slice(2)}`;
};
const after = (prefix, last) => `${prefix}${String(last ? Number(last.slice(prefix.length)) + 1 : 1).padStart(6, "0")}`;

/** Gives an order its invoice number and date, once. Run inside a transaction. */
const issueInvoice = async (tx, order, now = new Date()) => {
  // Written first, so that two invoices at the same moment wait for each other.
  const { count } = await tx.order.updateMany({ where: { id: order.id, invoiceNumber: null }, data: { invoiceDate: now } });
  if (count === 0) return;
  let invoiceNumber = `INV${String(order.id).padStart(8, "0")}`;
  if (order.sellerGstin) {
    const prefix = `G${yearOf(now)}-`;
    const last = await tx.order.findFirst({ where: { invoiceNumber: { startsWith: prefix } }, orderBy: { invoiceNumber: "desc" }, select: { invoiceNumber: true } });
    invoiceNumber = after(prefix, last?.invoiceNumber);
  }
  await tx.order.update({ where: { id: order.id }, data: { invoiceNumber } });
};

const creditNoteNumber = async (tx, now) => {
  const prefix = `C${yearOf(now)}-`;
  const last = await tx.returnRequest.findFirst({ where: { creditNoteNumber: { startsWith: prefix } }, orderBy: { creditNoteNumber: "desc" }, select: { creditNoteNumber: true } });
  return after(prefix, last?.creditNoteNumber);
};

module.exports = { issueInvoice, creditNoteNumber };
