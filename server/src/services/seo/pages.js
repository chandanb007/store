const prisma = require("../../config/prisma.js");
const { storeUrl } = require("../../helpers/storeUrl.js");
const { findOld } = require("../../helpers/oldAddresses.js");
const { buildMediaUrl } = require("../../helpers/urlHelper.js");
const { company } = require("../businessService.js");
const { getTheme } = require("../settingsService.js");
const productService = require("../productService.js");
const policies = require("../policies/policyService.js");
const settings = require("./settings.js");

/*
 * What search engines and link previews (WhatsApp, Facebook) are told about
 * each page of the store. The one place that decides it: the store asks for it
 * on every page change (client/src/components/PageHead.jsx), and when this
 * server also serves the store, it is already in the page (storePages.js).
 */
const PRIVATE = {
  cart: "Cart", checkout: "Checkout", wishlist: "Wishlist", account: "Your account",
  success: "Order placed", tracking: "Track your order", pay: "Pay for your order",
  "reset-password": "Reset your password", unsubscribe: "Unsubscribe", admin: "Admin",
};
const IN_STORE = { isEnabled: true, deletedAt: null, category: { isEnabled: true, deletedAt: null } };

const productPath = (slug) => `/product/${encodeURIComponent(slug)}`;
const categoryPath = (slug) => `/category/${encodeURIComponent(slug)}`;
const rupees = (value) => `₹${Number(value).toLocaleString("en-IN")}`;

/** One line, cut at a word: Google shows about 155 characters. */
const shorten = (text, max = 155) => {
  const line = String(text ?? "").replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : max).replace(/[\s,.;:–—-]+$/, "")}…`;
};
const smaller = (url) => (url?.includes("/uploads/") ? `${url}?w=800` : url);

const breadcrumbs = (steps) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: steps.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: storeUrl() + path })),
});
const productLinks = (products) => products.map((p) => [productPath(p.slug), p.title]);
const notFound = { status: 404, title: "Page not found", content: { heading: "Page not found", links: [["/shop", "All products"]] } };

const home = async ({ store, saved }) => {
  const { products, categories } = await productService.getShopProducts({ pageSize: 8 });
  const business = company();
  const url = `${storeUrl()}/`;
  const { title, description } = homeDefaults(store, categories);
  return {
    path: "/",
    fullTitle: saved.title || title,
    description: saved.description || description,
    image: products.find((p) => p.image)?.image,
    data: [
      { "@context": "https://schema.org", "@type": "WebSite", name: store.logoText, url },
      {
        "@context": "https://schema.org", "@type": "OnlineStore", name: store.logoText, url, logo: `${storeUrl()}/favicon.svg`,
        // Only what the owner has checked and saved on Invoices & GST.
        ...(business.saved && { legalName: business.name, email: business.email, telephone: business.phone }),
      },
    ],
    content: {
      heading: store.logoText,
      text: store.tagline,
      links: [["/shop", "All products"], ...categories.map((c) => [categoryPath(c.slug), c.name]), ...productLinks(products)],
    },
  };
};
const homeDefaults = (store, categories) => ({
  title: [store.logoText, store.tagline].filter(Boolean).join(" — "),
  description: shorten([
    store.tagline && `${store.tagline.replace(/[.\s]+$/, "")}.`,
    categories.length ? `Shop ${categories.slice(0, 4).map((c) => c.name).join(", ")}${categories.length > 4 ? " and more" : ""} at ${store.logoText}.` : `Shop online at ${store.logoText}.`,
  ].filter(Boolean).join(" ")),
});

const listing = async ({ store, query }, categoryKey) => {
  const search = (query.get("search") ?? "").trim();
  const key = categoryKey ?? query.get("category");
  let category = null;
  if (key) {
    category = await findCategory(key);
    if (!category) return notFound;
    // One address for each category: /shop?category=3 and older names lead there.
    if (categoryKey !== category.slug) {
      query.delete("category");
      return { redirect: categoryPath(category.slug) + (query.size ? `?${query}` : "") };
    }
  }
  const result = await productService.getShopProducts({ ...Object.fromEntries(query), pageSize: 12, category: category ? String(category.id) : "" });
  const { page, totalPages, total } = result.pagination;
  const name = category?.name ?? "All products";
  const base = category ? categoryPath(category.slug) : "/shop";
  const steps = [["Home", "/"], ["Shop", "/shop"], ...(category ? [[category.name, base]] : [])];
  return {
    path: page > 1 ? `${base}?page=${page}` : base,
    title: `${search ? `Results for "${shorten(search, 40)}"` : name}${page > 1 ? `, page ${page}` : ""}`,
    description: shorten(category?.description?.length > 40
      ? category.description
      : `${category?.description ? `${category.description.replace(/[.\s]+$/, "")}. ` : ""}Browse ${total} ${category ? `${category.name} ` : ""}product${total === 1 ? "" : "s"} at ${store.logoText}, with prices and customer reviews.`),
    // Search results and price filters repeat the same products: only the plain lists belong on Google.
    unlisted: Boolean(search || query.get("minPrice") || query.get("maxPrice")) || !result.products.length,
    image: buildMediaUrl(category?.image) ?? result.products.find((p) => p.image)?.image,
    data: [breadcrumbs(steps)],
    content: {
      heading: name,
      text: category?.description,
      links: [
        ...productLinks(result.products),
        ...(page > 1 ? [[page > 2 ? `${base}?page=${page - 1}` : base, "Previous page"]] : []),
        ...(page < totalPages ? [[`${base}?page=${page + 1}`, "Next page"]] : []),
        ...(category ? [["/shop", "All products"]] : result.categories.map((c) => [categoryPath(c.slug), c.name])),
      ],
    },
  };
};
/** By its address, id, name (older links) or an address it had before. */
const findCategory = async (key) => {
  const open = { isEnabled: true, deletedAt: null };
  const wanted = String(key).trim().toLowerCase();
  const all = await prisma.category.findMany({ where: open, select: { id: true, name: true, slug: true, description: true, image: true } });
  const match = (test) => all.find(test);
  return match((c) => c.slug === wanted) ?? match((c) => String(c.id) === wanted) ?? match((c) => c.name.toLowerCase() === wanted)
    ?? match((c) => c.id === findOld("category", wanted)) ?? null;
};

const product = async ({ store, query }, key) => {
  let item;
  try {
    item = await productService.getPublicProduct(key);
  } catch (error) {
    if (error.statusCode === 404) return { ...notFound, title: "Product not found" };
    throw error;
  }
  if (key !== item.slug) return { redirect: productPath(item.slug) + (query.size ? `?${query}` : "") };

  const path = productPath(item.slug);
  const prices = item.variants.map((v) => v.discountedPrice ?? v.price);
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  const inStock = item.variants.some((v) => v.qty > 0);
  const photos = [...item.productMedia].sort((a, b) => b.isPrimary - a.isPrimary || a.sortOrder - b.sortOrder).map((m) => m.media.url).filter(Boolean);
  const price = prices.length ? (low === high ? rupees(low) : `from ${rupees(low)}`) : null;
  const offer = {
    priceCurrency: "INR",
    availability: `https://schema.org/${inStock ? "InStock" : "OutOfStock"}`,
    itemCondition: "https://schema.org/NewCondition",
    url: storeUrl() + path,
    seller: { "@type": "Organization", name: store.logoText },
  };
  return {
    path,
    title: item.title,
    description: shorten(item.description) || `Buy ${item.title} at ${store.logoText}.`,
    image: photos[0],
    type: "product",
    tags: prices.length ? [
      ["meta", { property: "product:price:amount", content: String(low) }],
      ["meta", { property: "product:price:currency", content: "INR" }],
      ["meta", { property: "product:availability", content: inStock ? "in stock" : "out of stock" }],
    ] : [],
    data: [
      {
        "@context": "https://schema.org",
        "@type": "Product",
        name: item.title,
        description: shorten(item.description, 4900),
        ...(photos.length && { image: photos }),
        url: storeUrl() + path,
        ...(item.variants.length === 1 && { sku: item.variants[0].sku }),
        ...(item.category && { category: item.category.name }),
        ...(prices.length && {
          offers: low === high
            ? { "@type": "Offer", price: low, ...offer }
            : { "@type": "AggregateOffer", lowPrice: low, highPrice: high, offerCount: prices.length, ...offer },
        }),
        ...(item.reviewCount > 0 && { aggregateRating: { "@type": "AggregateRating", ratingValue: item.rating, reviewCount: item.reviewCount, bestRating: 5, worstRating: 1 } }),
      },
      breadcrumbs([["Home", "/"], [item.category.name, categoryPath(item.category.slug)], [item.title, path]]),
    ],
    content: {
      heading: item.title,
      text: [price && `${price}. ${inStock ? "In stock" : "Out of stock"}.`, item.description].filter(Boolean).join("\n"),
      image: smaller(photos[0]),
      links: [[categoryPath(item.category.slug), item.category.name], ["/shop", "All products"]],
    },
  };
};

const policy = async ({ store }, key) => {
  let page;
  try {
    page = await policies.getPublished(key);
  } catch (error) {
    if (error.statusCode === 404) return notFound;
    throw error;
  }
  const plain = page.text.replace(/^#+\s*/gm, "").replace(/\*\*/g, "");
  return {
    path: `/policies/${encodeURIComponent(key)}`,
    title: page.title,
    description: shorten(`${page.title} of ${store.logoText}. ${plain}`),
    data: [breadcrumbs([["Home", "/"], [page.title, `/policies/${encodeURIComponent(key)}`]])],
    content: { heading: page.title, text: plain, links: [["/", "Home"]] },
  };
};

const choose = async (context, parts) => {
  const [first, second] = parts;
  if (!first) return home(context);
  if (first === "shop" && parts.length === 1) return listing(context);
  if (parts.length === 2 && first === "category") return listing(context, second);
  if (parts.length === 2 && first === "product") return product(context, second);
  if (parts.length === 2 && first === "policies") return policy(context, second);
  if (Object.hasOwn(PRIVATE, first)) return { title: PRIVATE[first], unlisted: true };
  return notFound;
};

/**
 * For an address such as "/product/brass-lamp?option=3":
 * { redirect } or { status, title, tags: [["meta", {...}], ...], data: [...], content }
 */
const describePage = async (address) => {
  let parts;
  let url;
  try {
    url = new URL(String(address), "http://store.invalid");
    parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    parts = ["?"]; // not an address at all
  }
  const [{ theme: store }, saved] = await Promise.all([getTheme(), settings.read()]);
  const page = await choose({ store, saved, query: url?.searchParams ?? new URLSearchParams() }, parts);
  if (page.redirect) return { redirect: page.redirect };

  const title = page.fullTitle ?? `${page.title} | ${store.logoText}`;
  const listed = Boolean(page.path) && !page.unlisted && !saved.hidden;
  const image = smaller(page.image);
  const meta = (key, name, content) => (content ? [["meta", { [key]: name, content }]] : []);
  return {
    status: page.status ?? 200,
    title,
    tags: [
      ...meta("name", "description", page.description),
      ...meta("name", "robots", listed ? "max-image-preview:large" : "noindex"),
      ...(listed ? [["link", { rel: "canonical", href: storeUrl() + page.path }]] : []),
      ...(page.path ? [
        ...meta("property", "og:site_name", store.logoText),
        ...meta("property", "og:type", page.type ?? "website"),
        ...meta("property", "og:title", page.fullTitle ?? page.title),
        ...meta("property", "og:description", page.description),
        ...meta("property", "og:url", storeUrl() + page.path),
        ...meta("property", "og:image", image),
        ...meta("property", "og:locale", "en_IN"),
        ...meta("name", "twitter:card", image ? "summary_large_image" : "summary"),
      ] : []),
      ...(page.tags ?? []),
      ...(page.path === "/" ? [...meta("name", "google-site-verification", saved.googleCode), ...meta("name", "msvalidate.01", saved.bingCode)] : []),
    ],
    data: listed ? page.data ?? [] : [],
    content: page.content ?? null,
  };
};

/** Every page that belongs on Google: [{ path, changed, image }]. */
const listedPages = async () => {
  const [products, { pages }] = await Promise.all([
    prisma.product.findMany({
      where: IN_STORE,
      orderBy: { id: "desc" },
      select: {
        slug: true, updatedAt: true, category: { select: { slug: true } },
        productMedia: { where: { owner: "PRODUCT" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { media: { select: { url: true } } } },
      },
    }),
    policies.listPublished(),
  ]);
  const newest = products.reduce((latest, p) => (!latest || p.updatedAt > latest ? p.updatedAt : latest), null);
  const categories = new Map();
  for (const p of products) {
    const slug = p.category.slug;
    if (!categories.has(slug) || categories.get(slug) < p.updatedAt) categories.set(slug, p.updatedAt);
  }
  return [
    { path: "/", changed: newest },
    ...(products.length ? [{ path: "/shop", changed: newest }] : []),
    ...[...categories].map(([slug, changed]) => ({ path: categoryPath(slug), changed })),
    ...pages.map(({ key }) => ({ path: `/policies/${encodeURIComponent(key)}` })),
    ...products.map((p) => ({ path: productPath(p.slug), changed: p.updatedAt, image: buildMediaUrl(p.productMedia[0]?.media.url) })),
  ];
};

module.exports = { describePage, listedPages, homeDefaults, IN_STORE };
