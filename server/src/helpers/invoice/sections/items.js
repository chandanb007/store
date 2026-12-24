const { load, fill, raw, escapeHtml } = require("../template");
const { paise, rupees } = require("../money");

/** The table: a plain one, or one with the tax on each line for GST orders. */
const buildItems = ({ lines, tax, request }) => {
  const taxColumns = !tax ? [] : [
    { title: "HSN", align: "center", value: (l) => l.hsnCode ?? "-" },
    { title: "Taxable value", align: "right", value: (l) => paise(l.taxable), total: tax.totals.taxable },
    { title: "GST", align: "center", value: (l) => `${l.rate}%` },
    ...(tax.sameState
      ? [{ title: "CGST", align: "right", value: (l) => paise(l.cgst), total: tax.totals.cgst }, { title: tax.halfName, align: "right", value: (l) => paise(l.sgst), total: tax.totals.sgst }]
      : [{ title: "IGST", align: "right", value: (l) => paise(l.igst), total: tax.totals.igst }]),
  ];
  // Without GST, the discount and delivery are in the summary below the table.
  const plain = !tax && !request;
  const amountOf = (line) => (plain ? line.unitPrice * line.qty * 100 : line.amount);
  const columns = [
    { title: "Item", align: "left", html: (l) => `<strong>${escapeHtml(l.name)}</strong>${l.detail ? `<div>${escapeHtml(l.detail)}</div>` : ""}` },
    { title: "Qty", align: "center", value: (l) => l.qty },
    ...(request ? [] : [{ title: "Price", align: "right", value: (l) => rupees(l.unitPrice) }]),
    ...(tax && !request && lines.some((l) => l.discount) ? [{ title: "Discount", align: "right", value: (l) => paise(l.discount), total: lines.reduce((sum, l) => sum + l.discount, 0) }] : []),
    ...taxColumns,
    { title: request ? "Refund" : "Total", align: "right", value: (l) => paise(amountOf(l), plain ? 0 : 2), total: lines.reduce((sum, l) => sum + amountOf(l), 0) },
  ];
  const row = (cells, className) => `<tr class="${className}">${cells.map((cell, i) => `<td class="${columns[i].align}-align">${cell}</td>`).join("")}</tr>`;
  const body = lines.map((line) => row(columns.map((c) => (c.html ? c.html(line) : escapeHtml(c.value(line)))), "item-row"));
  const total = row(columns.map((c, i) => (i === 0 ? "TOTAL" : c.total === undefined ? "" : escapeHtml(paise(c.total, plain ? 0 : 2)))), "total-row");
  return fill(load("invoice/partials/items.html"), {
    headHtml: raw(columns.map((c) => `<th class="${c.align}-align">${escapeHtml(c.title)}</th>`).join("")),
    itemsHtml: raw(body.join("") + total),
  });
};

module.exports = { buildItems };
