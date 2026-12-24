/*
 * HTML emails. Email programs ignore most modern CSS, so these use tables and
 * inline styles, a 600px column, and system fonts after the store's font.
 * Everything that comes from customers or the database goes through esc().
 */

const { paymentLabel } = require("../../helpers/paymentLabels.js");
const { contact } = require("../businessService.js");

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const safeColor = (c, fallback) => (/^#[0-9a-f]{3,8}$/i.test(String(c)) ? c : fallback);
const FONT_STACK = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const brandFrom = (theme = {}) => ({
  name: theme.logoText || contact().name || "Our store",
  subtext: theme.logoSubtext || "",
  tagline: theme.tagline || "",
  accent: safeColor(theme.primaryGold, "#b89047"),
  dark: safeColor(theme.bgDark, "#0f172a"),
  font: theme.serifFont ? `'${String(theme.serifFont).replace(/[^a-z0-9 ]/gi, "")}',${FONT_STACK}` : FONT_STACK,
});

const button = (brand, href, label) => `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px">
    <tr><td style="border-radius:10px;background:${brand.accent}">
      <a href="${esc(href)}" style="display:inline-block;padding:13px 26px;font:600 15px ${FONT_STACK};color:#ffffff;text-decoration:none;border-radius:10px">${esc(label)}</a>
    </td></tr>
  </table>`;

const heading = (brand, text) =>
  `<h1 style="margin:0 0 12px;font:700 24px/1.3 ${brand.font};color:#0f172a">${esc(text)}</h1>`;
const para = (html) => `<p style="margin:0 0 16px;font:400 15px/1.6 ${FONT_STACK};color:#334155">${html}</p>`;
const small = (html) => `<p style="margin:0 0 8px;font:400 13px/1.6 ${FONT_STACK};color:#64748b">${html}</p>`;
const label = (text) =>
  `<div style="font:700 11px ${FONT_STACK};letter-spacing:1.2px;text-transform:uppercase;color:#64748b;margin:0 0 8px">${esc(text)}</div>`;
const card = (inner) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin:0 0 20px"><tr><td style="padding:18px 20px">${inner}</td></tr></table>`;

/** The page every email shares: preview line, brand header, white card, footer. */
const layout = (brand, { preheader, body, store, footer }) => {
  const seller = contact();
  const company = [seller.name, seller.addressLine].filter(Boolean).map(esc).join(", ");
  const reach = [
    seller.email && `<a href="mailto:${esc(seller.email)}" style="color:#64748b">${esc(seller.email)}</a>`,
    seller.phone && esc(seller.phone),
  ].filter(Boolean).join(" · ");
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${esc(brand.name)}</title>
<style>@media (max-width:620px){.wrap{width:100%!important}.pad{padding:24px 20px!important}.stack td{display:block!important;width:100%!important;padding:0 0 12px!important}}</style>
</head>
<body style="margin:0;padding:0;background:#eef2f6">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef2f6"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px">
    <tr><td style="background:${brand.dark};border-radius:16px 16px 0 0;padding:26px 36px">
      <a href="${esc(store)}" style="text-decoration:none">
        <div style="font:800 22px ${brand.font};color:#ffffff;letter-spacing:.3px">${esc(brand.name)}</div>
        ${brand.subtext ? `<div style="font:700 10px ${FONT_STACK};letter-spacing:2px;color:${brand.accent};margin-top:4px">${esc(brand.subtext)}</div>` : ""}
      </a>
    </td></tr>
    <tr><td style="height:4px;background:${brand.accent};font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td class="pad" style="background:#ffffff;padding:34px 36px;border-radius:0 0 16px 16px">${body}</td></tr>
    <tr><td style="padding:22px 24px;text-align:center">
      ${brand.tagline ? `<div style="font:italic 400 13px ${brand.font};color:#64748b;margin-bottom:10px">${esc(brand.tagline)}</div>` : ""}
      ${reach ? `<div style="font:400 12px ${FONT_STACK};color:#64748b;margin-bottom:6px">Questions? Just reply to this email or contact ${reach}</div>` : `<div style="font:400 12px ${FONT_STACK};color:#64748b;margin-bottom:6px">Questions? Just reply to this email.</div>`}
      ${company ? `<div style="font:400 11px ${FONT_STACK};color:#94a3b8">${company}</div>` : ""}
      <div style="font:400 11px ${FONT_STACK};color:#94a3b8;margin-top:6px">${footer ?? `You're receiving this because of activity on your ${esc(brand.name)} account.`}</div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
};

// ---------- pieces used by the order emails ----------

const STEPS = [
  { key: "PENDING", label: "Placed" },
  { key: "PROCESSING", label: "Packing" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "DELIVERED", label: "Delivered" },
];
const stepIndex = (status) => ({ PENDING: 0, PAID: 0, PROCESSING: 1, SHIPPED: 2, DELIVERED: 3 })[status] ?? 0;

const progress = (brand, status) => {
  const current = stepIndex(status);
  const cells = STEPS.map((step, i) => {
    const done = i <= current;
    return `<td align="center" width="25%" style="padding:0 2px">
      <div style="height:6px;border-radius:3px;background:${done ? brand.accent : "#e2e8f0"}"></div>
      <div style="font:${i === current ? 700 : 500} 12px ${FONT_STACK};color:${done ? "#0f172a" : "#94a3b8"};margin-top:8px">${done ? "✓ " : ""}${step.label}</div>
    </td>`;
  }).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px"><tr>${cells}</tr></table>`;
};

const itemRows = (items) =>
  items.map((item) => `
    <tr>
      <td width="64" style="padding:12px 12px 12px 0;border-bottom:1px solid #e2e8f0;vertical-align:top">
        ${item.imageUrl
          ? `<img src="${esc(item.imageUrl)}" width="56" height="56" alt="" style="display:block;width:56px;height:56px;border-radius:8px;object-fit:cover;background:#f1f5f9">`
          : `<div style="width:56px;height:56px;border-radius:8px;background:#f1f5f9"></div>`}
      </td>
      <td style="padding:12px 0;border-bottom:1px solid #e2e8f0;vertical-align:top">
        <div style="font:600 14px/1.4 ${FONT_STACK};color:#0f172a">${esc(item.productTitle)}</div>
        <div style="font:400 12px/1.5 ${FONT_STACK};color:#64748b">${esc([item.options, `SKU ${item.variantSku}`].filter(Boolean).join(" · "))}</div>
        <div style="font:400 12px/1.5 ${FONT_STACK};color:#64748b">Qty ${esc(item.qty)} × ${rupees(item.unitPrice)}</div>
      </td>
      <td align="right" style="padding:12px 0 12px 12px;border-bottom:1px solid #e2e8f0;vertical-align:top;font:600 14px ${FONT_STACK};color:#0f172a;white-space:nowrap">${rupees(item.totalPrice)}</td>
    </tr>`).join("");

const totalRow = (name, value, strong = false) => `
  <tr>
    <td style="padding:4px 0;font:${strong ? 700 : 400} ${strong ? 16 : 14}px ${FONT_STACK};color:${strong ? "#0f172a" : "#475569"}">${name}</td>
    <td align="right" style="padding:4px 0;font:${strong ? 700 : 500} ${strong ? 16 : 14}px ${FONT_STACK};color:#0f172a;white-space:nowrap">${value}</td>
  </tr>`;

const orderSummary = (order) => `
  ${label("Your items")}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${itemRows(order.items)}</table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 24px">
    ${totalRow("Subtotal", rupees(order.subtotal))}
    ${order.discount ? totalRow(`Discount${order.couponCode ? ` (${esc(order.couponCode)})` : ""}`, `−${rupees(order.discount)}`) : ""}
    ${totalRow("Shipping", order.shippingCharge ? rupees(order.shippingCharge) : "Free")}
    <tr><td colspan="2" style="padding:6px 0 0;border-top:1px solid #e2e8f0;font-size:0">&nbsp;</td></tr>
    ${totalRow("Total", rupees(order.grandTotal), true)}
  </table>`;

const addressAndPayment = (order) => {
  const address = [order.addressLine1, order.addressLine2, `${order.city}, ${order.state} ${order.postalCode}`, order.country]
    .filter(Boolean).map(esc).join("<br>");
  const method = esc(paymentLabel(order.payment) || "—");
  const paid = order.payment?.paymentStatus === "SUCCESS";
  return `<table role="presentation" class="stack" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr>
    <td width="50%" style="vertical-align:top;padding-right:12px">${card(`${label("Delivering to")}<div style="font:600 14px ${FONT_STACK};color:#0f172a;margin-bottom:4px">${esc(order.fullName)}</div><div style="font:400 13px/1.6 ${FONT_STACK};color:#475569">${address}<br>${esc(order.phone)}</div>`)}</td>
    <td width="50%" style="vertical-align:top;padding-left:12px">${card(`${label("Payment")}<div style="font:600 14px ${FONT_STACK};color:#0f172a;margin-bottom:4px">${method}</div><div style="font:400 13px/1.6 ${FONT_STACK};color:#475569">${paid ? `Paid ${rupees(order.grandTotal)}` : order.payment?.paymentMethod === "COD" ? `Please keep ${rupees(order.grandTotal)} ready when it arrives.` : `Amount due ${rupees(order.grandTotal)}`}</div>`)}</td>
  </tr></table>`;
};

const orderMeta = (order) =>
  small(`Order <strong style="color:#0f172a">${esc(order.orderNumber)}</strong> · placed ${esc(new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }))}`);

// ---------- the emails ----------

/** Fills {{placeholders}} with plain values (escaping happens where the text is placed). */
const fill = (text, values) =>
  String(text ?? "").replace(/\{\{\s*(\w+)\s*\}\}/g, (all, name) => (values[name] ?? all));
// The admin's message as paragraphs: blank lines split paragraphs, single line breaks stay.
const messageHtml = (text) =>
  String(text).split(/\n\s*\n/).map((p) => para(esc(p.trim()).replace(/\n/g, "<br>"))).join("");

const orderValues = (brand, order) => ({
  storeName: brand.name,
  // The customer, who isn't always the person it's delivered to (a gift, for example).
  firstName: order.user?.firstName || (order.fullName || "").split(" ")[0] || "there",
  email: order.user?.email || "",
  orderNumber: order.orderNumber,
  total: rupees(order.grandTotal),
  itemCount: String(order.items.reduce((n, i) => n + i.qty, 0)),
  paymentMethod: paymentLabel(order.payment),
});

const welcomeEmail = (brand, { user, links, copy }) => {
  const values = { storeName: brand.name, firstName: user.firstName || "there", email: user.email };
  const perk = (icon, title, text) => `<tr>
      <td width="40" style="vertical-align:top;padding:0 12px 14px 0"><div style="width:36px;height:36px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;text-align:center;font:18px/36px ${FONT_STACK}">${icon}</div></td>
      <td style="vertical-align:top;padding:0 0 14px"><div style="font:600 14px ${FONT_STACK};color:#0f172a">${title}</div><div style="font:400 13px/1.5 ${FONT_STACK};color:#64748b">${text}</div></td>
    </tr>`;
  const message = fill(copy.message, values);
  return {
    subject: fill(copy.subject, values),
    html: layout(brand, {
      store: links.store,
      preheader: message,
      body: `
        ${heading(brand, fill(copy.heading, values))}
        ${messageHtml(message)}
        ${button(brand, links.store, fill(copy.button, values))}
        <div style="height:24px"></div>
        ${label("With your account you can")}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          ${perk("📦", "Track every order", "See where your parcel is and download invoices any time.")}
          ${perk("♡", "Save a wishlist", "Keep the pieces you love and come back to them later.")}
          ${perk("⚡", "Check out faster", "Save your addresses once and reuse them.")}
        </table>
        ${small(`Didn't create this account? Reply to this email and we'll look into it.`)}`,
    }),
    text: `${fill(copy.heading, values)}\n\n${message}\n\n${fill(copy.button, values)}: ${links.store}`,
  };
};

const orderPlacedEmail = (brand, { order, links, hasInvoice, copy }) => {
  const values = orderValues(brand, order);
  const message = fill(copy.message, values);
  return {
    subject: fill(copy.subject, values),
    html: layout(brand, {
      store: links.store,
      preheader: message,
      body: `
        ${heading(brand, fill(copy.heading, values))}
        ${orderMeta(order)}
        ${messageHtml(message)}
        ${progress(brand, "PENDING")}
        ${button(brand, links.track, fill(copy.button, values))}
        <div style="height:24px"></div>
        ${orderSummary(order)}
        ${addressAndPayment(order)}
        ${hasInvoice ? small(`📎 Your invoice is attached as a PDF.`) : ""}
        ${small(`Changed your mind? You can cancel from <a href="${esc(links.orders)}" style="color:${brand.accent}">My Orders</a> until we start packing.`)}`,
    }),
    text: `${fill(copy.heading, values)}\nOrder ${order.orderNumber} · Total ${values.total}\n\n${message}\n\n${order.items.map((i) => `- ${i.productTitle} (${i.variantSku}) × ${i.qty}: ${rupees(i.totalPrice)}`).join("\n")}\n\nTrack your order: ${links.track}`,
  };
};

// event: PAID, PROCESSING, SHIPPED, DELIVERED, CANCELLED_BY_CUSTOMER or CANCELLED_BY_STORE
const statusEmail = (brand, { order, links, event, hasInvoice, copy }) => {
  const values = orderValues(brand, order);
  const message = fill(copy.message, values);
  const cancelled = event.startsWith("CANCELLED");
  // Cancelling starts the refund, so it may already count as refunded.
  const paidOnline = ["SUCCESS", "REFUNDED"].includes(order.payment?.paymentStatus) && order.payment?.paymentMethod !== "COD";
  const target = cancelled ? links.store : event === "DELIVERED" ? links.orders : links.track;
  const notes = cancelled
    ? paidOnline
      ? para(`Your payment of <strong>${rupees(order.grandTotal)}</strong> goes back to the way you paid. Banks usually take 5 to 7 working days to show it.`)
      : order.payment?.paymentMethod === "COD" ? para("It was cash on delivery, so there's nothing to pay.") : ""
    : "";
  return {
    subject: fill(copy.subject, values),
    html: layout(brand, {
      store: links.store,
      preheader: message,
      body: `
        ${heading(brand, fill(copy.heading, values))}
        ${orderMeta(order)}
        ${messageHtml(message)}
        ${notes}
        ${cancelled ? "" : progress(brand, event)}
        ${button(brand, target, fill(copy.button, values))}
        ${hasInvoice ? small("📎 Your invoice is attached as a PDF.") : ""}
        <div style="height:24px"></div>
        ${orderSummary(order)}`,
    }),
    text: `${fill(copy.heading, values)}\nOrder ${order.orderNumber}\n${message}\n\n${fill(copy.button, values)}: ${target}`,
  };
};

/** A return moved on. `request` has number, items [{ title, qty }], storeNote, sendTo, refund details. */
const returnEmail = (brand, { order, request, event, links, hasCreditNote, copy }) => {
  const values = { ...orderValues(brand, order), returnNumber: request.number, refundAmount: rupees(request.refundAmount) };
  const message = fill(copy.message, values);
  const box = (title, text) => (text ? card(`${label(title)}<div style="font:400 14px/1.6 ${FONT_STACK};color:#0f172a">${esc(text).replace(/\n/g, "<br>")}</div>`) : "");
  const list = request.items.map((item) => `${item.qty} × ${item.title}`).join("\n");
  const blocks = [
    [event === "RETURN_REJECTED" ? "Why" : "Message from us", ["RETURN_APPROVED", "RETURN_REJECTED"].includes(event) ? request.storeNote : null],
    ["Send it to", event === "RETURN_APPROVED" ? request.sendTo : null],
    ["Refund", event === "RETURN_REFUNDED" ? [`${values.refundAmount} by ${request.refundMethod}`, request.refundReference && `Reference: ${request.refundReference}`].filter(Boolean).join("\n") : null],
    ["Items", list],
  ].filter(([, text]) => text);
  return {
    subject: fill(copy.subject, values),
    html: layout(brand, {
      store: links.store,
      preheader: message,
      body: `
        ${heading(brand, fill(copy.heading, values))}
        ${orderMeta(order)}
        ${messageHtml(message)}
        ${blocks.map(([title, text]) => box(title, text)).join("")}
        ${button(brand, links.orders, fill(copy.button, values))}
        ${hasCreditNote ? small("📎 Your credit note is attached as a PDF.") : ""}`,
    }),
    text: `${fill(copy.heading, values)}\nOrder ${order.orderNumber} · Return ${request.number}\n\n${message}\n\n${blocks.map(([title, text]) => `${title}:\n${text}`).join("\n\n")}\n\n${fill(copy.button, values)}: ${links.orders}`,
  };
};

const passwordResetEmail = (brand, { user, link, expiresIn, links, copy }) => {
  const values = { storeName: brand.name, firstName: user.firstName || "there", email: user.email, expiresIn };
  const message = fill(copy.message, values);
  return {
    subject: fill(copy.subject, values),
    html: layout(brand, {
      store: links.store,
      preheader: message,
      body: `
        ${heading(brand, fill(copy.heading, values))}
        ${messageHtml(message)}
        ${button(brand, link, fill(copy.button, values))}
        <div style="height:20px"></div>
        ${small(`Button not working? Copy this link into your browser:<br><a href="${esc(link)}" style="color:${brand.accent};word-break:break-all">${esc(link)}</a>`)}
        ${card(`${label("Didn't ask for this?")}<div style="font:400 13px/1.6 ${FONT_STACK};color:#475569">You can ignore this email: your password stays the same. Never share this link. ${esc(brand.name)} will never ask for your password.</div>`)}`,
    }),
    text: `${fill(copy.heading, values)}\n\n${message}\n\n${fill(copy.button, values)}: ${link}\n\nDidn't ask for this? Ignore this email: your password stays the same.`,
  };
};

/** Invites someone to a staff account. The wording isn't editable: it's for the team, not customers. */
const staffInviteEmail = (brand, { user, link, days, areas, links }) => {
  const title = `Join the ${brand.name} team`;
  const message = `Hi ${user.firstName || "there"}, you've been given a staff account at ${brand.name}. Choose a password to start.`;
  return {
    subject: `Your staff account at ${brand.name}`,
    html: layout(brand, {
      store: links.store,
      preheader: message,
      footer: `You're receiving this because ${esc(brand.name)} added you to its staff.`,
      body: `
        ${heading(brand, title)}
        ${para(esc(message))}
        ${card(`${label("You can work with")}<div style="font:400 14px/1.6 ${FONT_STACK};color:#0f172a">${areas.map(esc).join("<br>")}</div>`)}
        ${button(brand, link, "Choose a password")}
        <div style="height:20px"></div>
        ${small(`The link works for ${days} days, once. Button not working? Copy this into your browser:<br><a href="${esc(link)}" style="color:${brand.accent};word-break:break-all">${esc(link)}</a>`)}
        ${small("Don't share this link. Not expecting it? You can ignore this email.")}`,
    }),
    text: `${title}\n\n${message}\n\nYou can work with: ${areas.join(", ")}\n\nChoose a password (works for ${days} days): ${link}\n\nDon't share this link. Not expecting it? Ignore this email.`,
  };
};

/** A bulk email: the admin's words, an optional button, and an unsubscribe link. */
const campaignEmail = (brand, { user, links, copy }) => {
  const values = { storeName: brand.name, firstName: user.firstName || "there", email: user.email };
  const message = fill(copy.message, values);
  const hasButton = Boolean(copy.button);
  const href = copy.buttonUrl || links.store;
  return {
    subject: fill(copy.subject, values),
    html: layout(brand, {
      store: links.store,
      preheader: message,
      body: `
        ${heading(brand, fill(copy.heading, values))}
        ${messageHtml(message)}
        ${hasButton ? button(brand, href, fill(copy.button, values)) : ""}`,
      footer: `You're receiving this because you have an account with ${esc(brand.name)}. <a href="${esc(links.unsubscribe)}" style="color:#64748b">Unsubscribe from offers</a>`,
    }),
    text: `${fill(copy.heading, values)}\n\n${message}${hasButton ? `\n\n${fill(copy.button, values)}: ${href}` : ""}\n\nUnsubscribe from offers: ${links.unsubscribe}`,
  };
};

module.exports = { campaignEmail, staffInviteEmail, brandFrom, welcomeEmail, orderPlacedEmail, statusEmail, returnEmail, passwordResetEmail, esc };
