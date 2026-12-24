const express = require("express");
const fs = require("fs/promises");
const path = require("path");
const seo = require("../services/seo/seoService");
const maintenance = require("../middleware/maintenance");

/*
 * /robots.txt and /sitemap.xml, and with SERVE_STORE=TRUE the store itself: the
 * built client (client/dist), with each page's title, description and product
 * details already in it. WhatsApp and Facebook read only that, and search
 * engines get a real "not found" or "moved" answer.
 */
const DIST = () => process.env.CLIENT_DIST || path.join(__dirname, "../../../client/dist");

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// "<" can't end the script early.
const toScript = (data) => `<script type="application/ld+json" data-seo>${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

const headOf = ({ title, tags, data }) => [
  `<title>${escapeHtml(title)}</title>`,
  ...tags.map(([tag, attributes]) => `<${tag} data-seo ${Object.entries(attributes).map(([k, v]) => `${k}="${escapeHtml(v)}"`).join(" ")} />`),
  ...data.map(toScript),
].join("\n    ");

// For readers that don't run scripts.
const bodyOf = ({ heading, text, image, links = [] }) => `<noscript><main><h1>${escapeHtml(heading)}</h1>${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(heading)}" width="400" />` : ""}${
  String(text ?? "").split(/\n+/).filter(Boolean).map((line) => `<p>${escapeHtml(line)}</p>`).join("")}<ul>${
  links.map(([href, label]) => `<li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>`).join("")}</ul></main></noscript>`;

const fillPage = (html, page) => html
  .replace(/<title>[^<]*<\/title>/, () => headOf(page))
  .replace('<div id="root"></div>', (root) => (page.content ? `${root}\n    ${bodyOf(page.content)}` : root));

const pageHeaders = (req, res, next) => {
  // The rest of the page's policy is a <meta> tag that the build puts in (client/vite.config.ts).
  res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
  res.setHeader("Permissions-Policy", 'camera=(), microphone=(), geolocation=(), payment=(self "https://api.razorpay.com")');
  res.removeHeader("Cross-Origin-Opener-Policy"); // banks open their own window while paying
  next();
};

const showPage = async (req, res, next) => {
  if (!["GET", "HEAD"].includes(req.method)) return next();
  let html;
  try {
    html = await fs.readFile(path.join(DIST(), "index.html"), "utf8");
  } catch {
    return res.status(503).type("text").send("The store hasn't been built yet. Run `npm run build` in the client folder.");
  }
  res.setHeader("Cache-Control", "no-cache");
  let page;
  try {
    page = maintenance.enter(res) ? await seo.describePage(req.originalUrl) : null;
  } catch (error) {
    console.error(`[page ${req.path}]`, error);
  }
  // The page still opens for shoppers; search engines come back later.
  if (!page) return res.status(503).setHeader("Retry-After", "60").type("html").send(html);
  if (page.redirect) return res.redirect(301, page.redirect);
  return res.status(page.status).type("html").send(fillPage(html, page));
};

const searchFiles = express.Router();
searchFiles.get("/robots.txt", (req, res) => res.set("Cache-Control", "public, max-age=3600").type("text").send(seo.robots()));
searchFiles.get("/sitemap.xml", maintenance.gate, async (req, res, next) => {
  try {
    res.set("Cache-Control", "public, max-age=3600").type("application/xml").send(await seo.sitemap());
  } catch (error) {
    res.removeHeader("Cache-Control");
    next(error);
  }
});

/** `limit` covers the pages, which read the database, not the files. */
const storeFront = (limit) => {
  const router = express.Router();
  router.use(pageHeaders);
  // File names in assets/ change with their content, so browsers can keep them.
  router.use("/assets", express.static(path.join(DIST(), "assets"), { maxAge: "1y", immutable: true, index: false, fallthrough: false }));
  router.use(express.static(DIST(), { index: false, redirect: false, maxAge: "1h" }));
  router.use(limit, showPage);
  return router;
};

module.exports = { searchFiles, storeFront, fillPage };
