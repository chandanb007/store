const { createHash } = require("crypto");
const puppeteer = require("puppeteer");
const { load, fill, raw, forgetTemplates } = require("./template");
const { buildHeader } = require("./sections/header");
const { buildCustomer } = require("./sections/customer");
const { buildItems } = require("./sections/items");
const { buildSignatory } = require("./sections/signatory");
const { buildSummary } = require("./sections/summary");
const { buildFooter } = require("./sections/footer");
const { invoiceFonts } = require("./fonts");
const { describeDocument } = require("./document");
const { generateQRCode } = require("../qrCodeGenerator");
const { trackingUrl } = require("../trackingLink");
const { company } = require("../../services/businessService");

// One headless Chrome is started on the first invoice and reused: starting it
// takes a second or more, a new tab takes a few milliseconds. Puppeteer closes
// it when the server stops.
let browserPromise = null;
const getBrowser = () => {
  if (!browserPromise) {
    browserPromise = puppeteer.launch().then((browser) => {
      browser.on("disconnected", () => { browserPromise = null; });
      return browser;
    }).catch((error) => {
      browserPromise = null;
      throw error;
    });
  }
  return browserPromise;
};

const ALLOWED_REQUEST = /^(data:|about:blank$)/;

// `request` is a refunded return: its credit note is printed instead.
const buildInvoiceHtml = async (order, request) => {
  // The oldest orders have no order number.
  const reference = order.orderNumber || String(order.id);
  const context = {
    order,
    seller: company(),
    ...describeDocument(order, request),
    qrCode: await generateQRCode(trackingUrl(reference)),
  };
  return fill(load("invoice/invoice.html"), {
    title: `${context.title} ${request?.creditNoteNumber ?? order.invoiceNumber}`,
    header: raw(buildHeader(context)),
    customer: raw(buildCustomer(context)),
    items: raw(buildItems(context)),
    signatory: raw(buildSignatory(context)),
    summary: raw(buildSummary(context)),
    footer: raw(buildFooter(context)),
    styles: raw(`<style>${invoiceFonts()}${load("styles/invoice.css")}</style>`),
  });
};

// Printing takes about half a second, so recent PDFs are kept. The key is the
// invoice's whole content: any change to the order or template prints a new
// one. In memory only, as invoices hold customers' details.
const MAX_KEPT = 100; // about 11 MB
const printed = new Map();

const generateInvoice = async (order, request = null) => {
  const html = await buildInvoiceHtml(order, request);
  const key = createHash("sha256").update(html).digest("hex");
  const pdf = printed.get(key) ?? (await printPdf(html));
  printed.delete(key); // re-added last, so the least used goes first
  printed.set(key, pdf);
  if (printed.size > MAX_KEPT) printed.delete(printed.keys().next().value);
  return pdf;
};

const printedSize = () => ({ count: printed.size, bytes: [...printed.values()].reduce((sum, pdf) => sum + pdf.length, 0) });
const clearPrinted = () => {
  const size = printedSize();
  printed.clear();
  forgetTemplates();
  return size;
};

const printPdf = async (html) => {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    // No scripts and no outside requests, whatever the invoice's text
    // contains (its images and fonts are inline data: URLs).
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (ALLOWED_REQUEST.test(request.url())) request.continue();
      else request.abort();
    });
    await page.setContent(html, { waitUntil: "load" });
    return await page.pdf({ format: "A4", printBackground: true });
  } finally {
    await page.close().catch(() => {});
  }
};

module.exports = {
  generateInvoice,
  buildInvoiceHtml,
  printedSize,
  clearPrinted,
};
