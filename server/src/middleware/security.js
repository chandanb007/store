// Small security middleware, written here so the app needs no extra packages.

// Browser hardening headers for every API response and uploaded file.
const securityHeaders = (req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  // Product images are shown by the store on another origin (the client).
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  // API responses and uploads are never pages: block scripts if one is opened.
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  // Over HTTPS, browsers must keep using HTTPS for this site.
  if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  // Orders, addresses and profiles must not be kept by browsers or proxies.
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
    // Search engines may read answers to draw the store's pages, not list them.
    res.setHeader("X-Robots-Tag", "noindex");
  }
  next();
};

// Only the store's own front end may call the API from a browser.
// CLIENT_ORIGIN takes a comma-separated list, e.g. "https://shop.example.com".
const allowedOrigins = () =>
  (process.env.CLIENT_ORIGIN || "http://localhost:3000,http://127.0.0.1:3000")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    // No Origin header: server-to-server calls, curl, same-origin requests.
    if (!origin || allowedOrigins().includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  // Lets the store read the invoice file name.
  exposedHeaders: ["Content-Disposition"],
  maxAge: 600,
};

// In-memory limiter: at most `max` requests per key in each `windowMs`.
// With skipSuccessful, only failed requests (status 400+) count.
// Enough for one server process; use a shared store if the API is scaled out.
const rateLimit = ({ windowMs, max, key = (req) => req.ip, message, skipSuccessful = false }) => {
  const hits = new Map();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of hits) if (entry.resetAt <= now) hits.delete(k);
  }, windowMs);
  sweep.unref();

  return (req, res, next) => {
    const now = Date.now();
    const k = key(req);
    let entry = hits.get(k);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(k, entry);
    }
    if (entry.count >= max) {
      res.setHeader("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({ success: false, message });
    }
    entry.count += 1;
    if (skipSuccessful) {
      res.on("finish", () => {
        if (res.statusCode < 400 && entry.count > 0) entry.count -= 1;
      });
    }
    next();
  };
};

module.exports = { securityHeaders, corsOptions, rateLimit };
