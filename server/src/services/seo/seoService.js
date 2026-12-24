const prisma = require("../../config/prisma.js");
const { storeUrl } = require("../../helpers/storeUrl.js");
const { getTheme } = require("../settingsService.js");
const productService = require("../productService.js");
const settings = require("./settings.js");
const { describePage, listedPages, homeDefaults, IN_STORE } = require("./pages.js");

const SITEMAP_LIMIT = 50000; // the most Google reads from one file
const SHORT = 50; // characters; less says too little in search results

const escapeXml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const sitemap = async () => {
  const pages = (await settings.read()).hidden ? [] : (await listedPages()).slice(0, SITEMAP_LIMIT);
  const entries = pages.map(({ path, changed, image }) =>
    `<url><loc>${escapeXml(storeUrl() + path)}</loc>${changed ? `<lastmod>${changed.toISOString()}</lastmod>` : ""}${image ? `<image:image><image:loc>${escapeXml(image)}</image:loc></image:image>` : ""}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${entries.join("\n")}\n</urlset>\n`;
};

// Cart, account and similar pages aren't blocked here: search engines must open
// them to see that they are marked "noindex". Neither is /api: Google needs it
// to draw the store's pages.
const robots = () => `User-agent: *\nDisallow: /admin\n\nSitemap: ${storeUrl()}/sitemap.xml\n`;

/** Whether search engines could reach the address at all. */
const isPublicAddress = () => {
  try {
    const { protocol, hostname } = new URL(storeUrl());
    return protocol === "https:" && hostname.includes(".") && !/^[\d.]+$|\.(localhost|local|test)$/.test(hostname);
  } catch {
    return false;
  }
};

/** For the owner's SEO page. */
const overview = async () => {
  const [saved, { theme }, shop, pages, products, emptyCategories] = await Promise.all([
    settings.read(),
    getTheme(),
    productService.getShopProducts({ pageSize: 1 }),
    listedPages(),
    prisma.product.findMany({ where: IN_STORE, orderBy: { id: "desc" }, select: { id: true, title: true, description: true, _count: { select: { productMedia: { where: { owner: "PRODUCT" } } } } } }),
    prisma.category.findMany({ where: { isEnabled: true, deletedAt: null, OR: [{ description: null }, { description: "" }], products: { some: { isEnabled: true, deletedAt: null } } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const list = (items) => ({ count: items.length, items: items.slice(0, 10).map(({ id, title, name }) => ({ id, name: title ?? name })) });
  return {
    settings: saved,
    defaults: homeDefaults(theme, shop.categories),
    storeUrl: storeUrl(),
    addressReady: isPublicAddress(),
    servesStore: process.env.SERVE_STORE === "TRUE",
    pages: saved.hidden ? 0 : pages.length,
    products: products.length,
    todo: {
      noPhoto: list(products.filter((p) => !p._count.productMedia)),
      shortText: list(products.filter((p) => p.description.trim().length < SHORT)),
      categories: list(emptyCategories),
    },
  };
};

const save = async (input) => {
  await settings.save(input);
  return overview();
};

module.exports = { describePage, sitemap, robots, overview, save };
