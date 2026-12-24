const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { DIR } = require("../helpers/env");

// The built store, as Vite writes it. Has to be there before the app loads.
const DIST = path.join(DIR, "dist");
fs.mkdirSync(path.join(DIST, "assets"), { recursive: true });
fs.writeFileSync(path.join(DIST, "index.html"), '<!doctype html><html><head><title>Store</title><script type="module" src="/assets/a.js"></script></head><body><div id="root"></div></body></html>');
fs.writeFileSync(path.join(DIST, "assets/a.js"), "1");
Object.assign(process.env, { SERVE_STORE: "TRUE", CLIENT_DIST: DIST });
const { startStore } = require("../helpers/app");

const STORE = "http://store.test";
let api, prisma, make, owner;
before(async () => {
  ({ api, prisma, make } = await startStore());
  owner = await make.owner();
});

const describePage = async (address) => (await api.get(`/api/seo?path=${encodeURIComponent(address)}`)).data;
const tag = (page, name) => page.tags.map(([, a]) => a).find((a) => (a.name ?? a.property ?? a.rel) === name);
const content = (page, name) => tag(page, name)?.content;
const canonical = (page) => tag(page, "canonical")?.href;
const ofType = (page, type) => page.data.find((d) => d["@type"] === type);
// fetch follows redirects by itself, so these are asked for without it.
const http = require("http");
let base;
const open = (address, method = "GET") => new Promise((resolve, reject) => {
  http.request(base + address, { method }, (res) => {
    let text = "";
    res.setEncoding("utf8").on("data", (part) => { text += part; }).on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
  }).on("error", reject).end();
});
before(async () => {
  const server = await new Promise((resolve) => { const s = require("../../src/app").listen(0, "127.0.0.1", () => resolve(s)); });
  server.unref();
  base = `http://127.0.0.1:${server.address().port}`;
});

describe("what a page says about itself", () => {
  it("tells a product's name, price, stock and address", async () => {
    const item = await make.product({ title: "Brass Lamp & Co", slug: "brass-lamp-co", description: `Warm light.\n\n${"Made by hand in Moradabad. ".repeat(12)}`, price: 1500, discountedPrice: 1200, qty: 3 });
    const page = await describePage("/product/brass-lamp-co?option=4");
    const { theme } = (await api.get("/api/settings/theme")).data;
    assert.equal(page.title, `Brass Lamp & Co | ${theme.logoText}`);
    assert.equal(page.status, 200);
    assert.equal(canonical(page), `${STORE}/product/brass-lamp-co`);
    const text = content(page, "description");
    assert.ok(text.startsWith("Warm light. Made by hand") && text.length <= 156 && text.endsWith("…"), text);
    const product = ofType(page, "Product");
    assert.deepEqual([product.offers["@type"], product.offers.price, product.offers.priceCurrency, product.offers.availability], ["Offer", 1200, "INR", "https://schema.org/InStock"]);
    assert.equal(product.aggregateRating, undefined);
    assert.deepEqual(ofType(page, "BreadcrumbList").itemListElement.map((i) => i.position), [1, 2, 3]);

    await prisma.productVariant.update({ where: { id: item.id }, data: { qty: 0 } });
    await prisma.productVariant.create({ data: { productId: item.productId, sku: "SEO-2", price: 2000, qty: 0 } });
    const shopper = await make.customer();
    await prisma.review.create({ data: { productId: item.productId, userId: shopper.id, rating: 4 } });
    const later = ofType(await describePage("/product/brass-lamp-co"), "Product");
    assert.deepEqual([later.offers["@type"], later.offers.lowPrice, later.offers.highPrice, later.offers.availability], ["AggregateOffer", 1200, 2000, "https://schema.org/OutOfStock"]);
    assert.deepEqual([later.aggregateRating.ratingValue, later.aggregateRating.reviewCount], [4, 1]);
  });
  it("sends a product's number to its name, and hidden or unknown ones nowhere", async () => {
    const item = await make.product();
    assert.equal((await describePage(`/product/${item.productId}?option=9`)).redirect, `/product/${item.product.slug}?option=9`);
    await prisma.product.update({ where: { id: item.productId }, data: { isEnabled: false } });
    for (const address of [`/product/${item.product.slug}`, "/product/none", "/nowhere", "/product/a/b", "/policies/none", "/category/none", "/product/%E0%A4%A", "//evil.test/x"]) {
      const page = await describePage(address);
      assert.deepEqual([page.status, content(page, "robots"), canonical(page), page.data.length], [404, "noindex", undefined, 0], address);
    }
  });
  it("gives each category one address", async () => {
    const shelf = await make.category({ name: "Wall Art", slug: "wall-art" });
    for (let i = 0; i < 13; i += 1) await make.product({ categoryId: shelf.id });
    const page = await describePage("/category/wall-art?sort=price-low");
    assert.match(page.title, /^Wall Art \| /);
    assert.equal(canonical(page), `${STORE}/category/wall-art`);
    assert.match(content(page, "description"), /13 Wall Art products/);
    for (const old of [shelf.id, "Wall Art", "WALL-ART"]) assert.equal((await describePage(`/shop?category=${old}`)).redirect, "/category/wall-art");
    assert.equal((await describePage(`/shop?category=${shelf.id}&sort=rating`)).redirect, "/category/wall-art?sort=rating");
    const second = await describePage("/category/wall-art?page=2");
    assert.match(second.title, /page 2/);
    assert.equal(canonical(second), `${STORE}/category/wall-art?page=2`);
    for (const address of ["/category/wall-art?page=3", "/category/wall-art?minPrice=5", "/shop?search=x", "/cart", "/account", "/tracking/ORD1", "/admin/orders"]) {
      const hidden = await describePage(address);
      assert.deepEqual([hidden.status, content(hidden, "robots"), canonical(hidden)], [200, "noindex", undefined], address);
    }
  });
  it("shop lists answer to the category's address too", async () => {
    const { data } = await api.get("/api/product?category=wall-art");
    assert.equal(data.pagination.total, 13);
    assert.equal(data.categories.find((c) => c.name === "Wall Art").slug, "wall-art");
    assert.equal((await api.get("/api/product?category=none")).data.pagination.total, 0);
  });
});

describe("renaming", () => {
  it("keeps a product's and category's earlier addresses working", async () => {
    const shelf = await make.category({ name: "Old Shelf", slug: "old-shelf" });
    const item = await make.product({ categoryId: shelf.id, title: "Old Name", slug: "old-name" });
    const rename = async (title) => {
      const form = new FormData();
      const values = { title, description: "A long enough description", categoryId: shelf.id, isEnabled: "true", variants: JSON.stringify([{ id: item.id, sku: item.sku, price: 1000, qty: 10, isEnabled: true }]) };
      for (const [key, value] of Object.entries(values)) form.set(key, String(value));
      const reply = await api.post(`/api/admin/product/${item.productId}`, { as: owner, form });
      assert.equal(reply.status, 200, reply.message);
    };
    await rename("New Name");
    await rename("Newest Name");
    for (const old of ["old-name", "new-name"]) {
      assert.equal((await describePage(`/product/${old}`)).redirect, "/product/newest-name");
      assert.equal((await api.get(`/api/product/${old}`)).data.id, item.productId);
    }
    assert.equal((await api.put(`/api/admin/category/${shelf.id}`, { as: owner, body: { name: "New Shelf" } })).status, 200);
    assert.equal((await describePage("/category/old-shelf")).redirect, "/category/new-shelf");
    assert.equal((await api.get("/api/product?category=old-shelf")).data.pagination.total, 1);

    // Someone else has the address now: it's theirs.
    const other = await make.product({ title: "Old Name", slug: "old-name" });
    assert.equal((await api.get("/api/product/old-name")).data.id, other.productId);
    assert.equal((await api.get("/api/product/constructor")).status, 404);
  });
});

describe("the owner's settings", () => {
  const URL_ = "/api/admin/seo";
  const save = (body) => api.put(URL_, { as: owner, body });
  it("change the home page only", async () => {
    const before = (await api.get(URL_, { as: owner })).data;
    assert.equal((await describePage("/")).title, before.defaults.title);
    const reply = await save({ title: "  Lamps   from Pune ", description: "Hand-made.", googleCode: '<meta name="google-site-verification" content="abcDEF_123-456789" />' });
    assert.equal(reply.status, 200);
    assert.equal(reply.data.settings.googleCode, "abcDEF_123-456789");
    const page = await describePage("/");
    assert.deepEqual([page.title, content(page, "description"), content(page, "google-site-verification")], ["Lamps from Pune", "Hand-made.", "abcDEF_123-456789"]);
    assert.equal(content(await describePage("/shop"), "google-site-verification"), undefined);
    assert.ok(ofType(page, "WebSite") && ofType(page, "OnlineStore"));
    assert.equal(ofType(page, "OnlineStore").email, undefined, "sample business details stay private");
  });
  it("refuse what can't be right", async () => {
    const before = (await api.get(URL_, { as: owner })).data.settings;
    for (const body of [{ title: "x".repeat(71) }, { description: "x".repeat(201) }, { googleCode: '"><script>' }, { bingCode: "a b" }, { hidden: "yes" }, { title: 5 }]) {
      const reply = await save(body);
      assert.equal(reply.status, 400, JSON.stringify(body));
      assert.doesNotMatch(reply.message, /"|undefined|\{/);
    }
    assert.deepEqual((await api.get(URL_, { as: owner })).data.settings, before);
  });
  it("list what is left to do", async () => {
    const item = await make.product({ description: "Too short" });
    const { todo, addressReady, servesStore } = (await api.get(URL_, { as: owner })).data;
    assert.deepEqual([addressReady, servesStore], [false, true]);
    for (const list of [todo.shortText, todo.noPhoto]) assert.ok(list.items.some((p) => p.id === item.productId));
    assert.ok(todo.categories.items.length <= 10 && todo.categories.count > 0);
  });
  it("can hide the whole store", async () => {
    await save({ hidden: true });
    const page = await describePage("/");
    assert.deepEqual([content(page, "robots"), canonical(page), page.data.length], ["noindex", undefined, 0]);
    assert.doesNotMatch((await open("/sitemap.xml")).text, /<loc>/);
    await save({ hidden: false });
    assert.equal(canonical(await describePage("/")), `${STORE}/`);
  });
});

describe("the pages themselves", () => {
  it("lists every page on sale in the sitemap", async () => {
    const [shown, off] = [await make.product(), await make.product({ enabled: false })];
    const odd = await make.product({ title: "दीपक", slug: "दीपक" });
    const { status, headers, text } = await open("/sitemap.xml");
    assert.equal(status, 200);
    assert.match(headers["content-type"], /xml/);
    const pages = [...text.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    for (const address of ["/", "/shop", "/category/wall-art", `/product/${shown.product.slug}`, `/product/${encodeURIComponent(odd.product.slug)}`]) assert.ok(pages.includes(STORE + address), address);
    assert.ok(!text.includes(`/product/${off.product.slug}<`));
    assert.equal(new Set(pages).size, pages.length);
    const robots = await open("/robots.txt");
    assert.match(robots.text, /Disallow: \/admin\n/);
    assert.doesNotMatch(robots.text, /\/api/);
    assert.match(robots.text, /Sitemap: http:\/\/store\.test\/sitemap\.xml/);
  });
  it("arrive with their title and text, safely", async () => {
    await make.product({ title: 'Lamp "A" <b>$&', slug: "lamp-a", description: "</script><script>alert(1)</script> $' text that goes on" });
    const { status, headers, text } = await open("/product/lamp-a");
    assert.equal(status, 200);
    assert.match(text, /<title>Lamp &quot;A&quot; &lt;b&gt;\$&amp; \| /);
    assert.doesNotMatch(text, /<script>alert|<b>/);
    assert.equal(text.match(/<\/html>/g).length, 1);
    const data = [...text.matchAll(/<script type="application\/ld\+json" data-seo>(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    assert.equal(data.find((d) => d["@type"] === "Product").name, 'Lamp "A" <b>$&');
    assert.match(text, /<div id="root"><\/div>\s*<noscript><main><h1>/);
    assert.equal(headers["content-security-policy"], "frame-ancestors 'none'");
    assert.equal(headers["cross-origin-opener-policy"], undefined);
    assert.equal(headers["cache-control"], "no-cache");
  });
  it("answer moved, missing and private pages properly", async () => {
    const item = await make.product();
    const moved = await open(`/product/${item.productId}`);
    assert.deepEqual([moved.status, moved.headers.location], [301, `/product/${item.product.slug}`]);
    assert.equal((await open("/no-such-page")).status, 404);
    assert.equal((await open("/%")).status, 404);
    assert.match((await open("/account")).text, /noindex/);
    assert.equal((await open("/cart", "HEAD")).status, 200);
    const script = await open("/assets/a.js");
    assert.deepEqual([script.status, script.text], [200, "1"]);
    assert.match(script.headers["cache-control"], /immutable/);
    assert.equal((await open("/assets/none.js")).status, 404);
    assert.match((await open("/uploads/none.jpg")).headers["content-type"], /json/);
    const answer = await open("/api/none");
    assert.deepEqual([answer.status, answer.headers["x-robots-tag"]], [404, "noindex"]);
    assert.notEqual((await open("/", "POST")).status, 200);
  });
});
