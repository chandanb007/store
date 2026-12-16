const { load, fill, raw, escapeHtml } = require("../template");
const { formatVariantAttributes } = require("../../productVariantHelper");

const buildItems = ({ order }) => {
  const rows = order.items
    .map((item) => {
      const attributes = formatVariantAttributes(item.variant?.variantValues ?? []);
      return `
        <tr class="item-row">
            <td class="left-align text-sm">
                <strong>${escapeHtml(item.productTitle)}</strong>
                <div>
                    SKU: ${escapeHtml(item.variantSku)}${attributes ? ` | ${escapeHtml(attributes)}` : ""}
                </div>
            </td>
            <td class="center-align">${escapeHtml(item.qty)}</td>
            <td class="right-align">Rs ${escapeHtml(item.unitPrice)}</td>
            <td class="right-align">
                Rs ${escapeHtml(item.totalPrice)}
            </td>
        </tr>`;
    })
    .join("");
  const total = `
    <tr class="total-row">
        <td class="left-align">TOTAL</td>
        <td class="center-align">
            ${order.items.reduce((sum, item) => sum + item.qty, 0)}
        </td>
        <td></td>
        <td class="right-align">
            Rs ${escapeHtml(order.subtotal)}
        </td>
    </tr>
    `;
  return fill(load("invoice/partials/items.html"), { itemsHtml: raw(rows + total) });
};

module.exports = { buildItems };
