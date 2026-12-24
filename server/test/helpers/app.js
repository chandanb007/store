/*
 * Starts the store's API for one test file:
 *
 *   const { api, prisma, make } = await startStore();
 *   const reply = await api.get("/api/cart", { as: await make.customer() });
 *   reply.status, reply.data, reply.message
 */
const { after } = require("node:test");
const fs = require("fs");
const path = require("path");
const env = require("./env");

// Registered here, while the test file loads: inside a before() it would run
// as soon as that before() is done.
let running = null;
after(async () => {
  if (running) {
    running.server.closeAllConnections();
    await new Promise((resolve) => { running.server.close(resolve); });
    await running.prisma.$disconnect();
    saveNote(running);
  }
  await env.cleanUp();
});

/** Notes which endpoints gave this test file a successful answer: see devTests/endpoints.js. */
const TESTS = path.join(__dirname, "..");
const saveNote = ({ routes, used }) => {
  const [folder, name] = path.relative(TESTS, process.argv[1] ?? "").split(path.sep);
  if (folder !== "api" || !name) return;
  const notes = path.join(TESTS, require("../../src/services/devTests/endpoints").NOTES);
  fs.mkdirSync(notes, { recursive: true });
  fs.writeFileSync(path.join(notes, `${name}.json`), JSON.stringify({ routes, used: [...used].sort() }));
};
const noteAnswers = (server, used) => server.on("request", (req, res) => res.on("finish", () => {
  if (req.route && res.statusCode < 400) used.add(`${req.method} ${req.baseUrl}${req.route.path === "/" ? "" : req.route.path}`);
}));

/** Every endpoint of the app: ["GET /api/cart", ...]. Call before the app is loaded. */
const watchRoutes = () => {
  const express = require("express");
  const mounted = [];
  const use = express.application.use;
  express.application.use = function record(where, ...handlers) {
    if (typeof where === "string") for (const h of handlers.flat()) if (h?.stack) mounted.push([where, h]);
    return use.call(this, where, ...handlers);
  };
  return (app) => {
    express.application.use = use;
    const read = (stack, prefix) => stack.filter((layer) => layer.route)
      .flatMap(({ route }) => Object.keys(route.methods).map((m) => `${m.toUpperCase()} ${prefix}${route.path === "/" ? "" : route.path}`));
    return [...read(app.router.stack, ""), ...mounted.flatMap(([where, router]) => read(router.stack, where))];
  };
};

let visitors = 0;
/** A new made-up network address. */
const newAddress = () => {
  visitors += 1;
  return `10.${(visitors >> 16) & 255}.${(visitors >> 8) & 255}.${visitors & 255}`;
};

const startStore = async ({ emails = false, settings = {} } = {}) => {
  // Order emails carry a PDF invoice, which is slow: only tests about emails send them.
  if (!emails) env.writeSettings("notifications.json", { emailEnabled: false });
  for (const [name, value] of Object.entries(settings)) env.writeSettings(name, value);

  const listRoutes = watchRoutes();
  const app = require("../../src/app");
  const routes = listRoutes(app);
  const prisma = require("../../src/config/prisma");
  const [{ file }] = (await prisma.$queryRawUnsafe("PRAGMA database_list")).filter((db) => db.name === "main");
  if (path.resolve(file).toLowerCase() !== path.resolve(env.DB_FILE).toLowerCase()) {
    throw new Error(`Refusing to run: the store opened ${file}, not the test database.`);
  }

  const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const used = new Set();
  noteAnswers(server, used);
  running = { server, prisma, routes, used };

  /** options: as (a user from make), body (sent as JSON), form (FormData), raw, from (network address), headers */
  const request = async (method, url, { as, token = as?.token, body, form, raw, from = newAddress(), headers = {} } = {}) => {
    const response = await fetch(base + url, {
      method,
      headers: {
        "X-Forwarded-For": from,
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...headers,
      },
      body: form ?? raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    const json = response.headers.get("content-type")?.includes("json") ? JSON.parse(bytes.toString("utf8")) : null;
    return { status: response.status, headers: response.headers, bytes, json, data: json?.data, message: json?.message };
  };
  const api = {
    request,
    ...Object.fromEntries(["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => [m.toLowerCase(), (url, options) => request(m, url, options)])),
  };
  return { app, api, prisma, routes, make: require("./data")(prisma, api) };
};

/** Waits for something done in the background. */
const until = async (check, what = "it", ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Waited ${ms / 1000}s for ${what}.`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

module.exports = { startStore, until, newAddress };
