const express = require("express");
const cors = require("cors");
const { errorHandler } = require("./middleware/errorHandler");
const path = require("path");

const categoryRoutes = require("./routes/admin/categoryRoutes");
const publicCategoryRoutes = require("./routes/public/categoryRoutes");
const adminProductRoutes = require("./routes/admin/adminProductRoutes");
const authRoutes = require("./routes/authRoutes");
const orderRoutes = require("./routes/orderRoutes");
const addressRoutes = require("./routes/addressRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const cartRoutes = require("./routes/cartRoutes");
const wishListRoutes = require("./routes/wishListRoutes");
const couponRoutes = require("./routes/couponRoutes");
const checkoutRoutes = require("./routes/checkout");
const adminOrderRoutes = require("./routes/adminOrderRoutes");
const customerRoutes = require("./routes/admin/customerRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const adminReviewRoutes = require("./routes/admin/reviewRoutes");
const reportRoutes = require("./routes/admin/reportRoutes");
const notificationRoutes = require("./routes/admin/notificationRoutes");
const campaignRoutes = require("./routes/admin/campaignRoutes");
const marketingRoutes = require("./routes/marketingRoutes");
const settingsRoutes = require("./routes/settingsRoutes");
const trackingRoutes = require("./routes/trackingRoutes");
const { securityHeaders, corsOptions, rateLimit } = require("./middleware/security");
const { servePhotoSize } = require("./helpers/photoSizes");
const publicProductRoutes = require("./routes/public/productRoutes");

const app = express();

app.disable("x-powered-by");
// Each query parameter is one piece of text. Sent twice (?search=a&search=b),
// the last one counts instead of arriving as a list.
app.set("query parser", (query) => Object.fromEntries(new URLSearchParams(query ?? "")));
// Behind a proxy (nginx, a load balancer) set TRUST_PROXY so req.ip is the
// shopper's address, which the login rate limit relies on.
if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY);
app.use(securityHeaders);
app.use(cors(corsOptions));
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));

// Every network address gets a fair share: requests per minute in total, and
// fewer for changes (orders, reviews, uploads). Raise them with the settings
// below if many shoppers share one address (an office, a mobile network).
const visitorKey = (req) => `ip:${req.ip}`;
const perMinute = (name, fallback) => Number(process.env[name]) || fallback;
app.use("/api", rateLimit({
  windowMs: 60 * 1000,
  max: perMinute("RATE_LIMIT_PER_MINUTE", 300),
  key: (req) => `api:${visitorKey(req)}`,
  message: "Too many requests. Please wait a minute and try again.",
}));
const writeLimit = rateLimit({
  windowMs: 60 * 1000,
  max: perMinute("WRITE_LIMIT_PER_MINUTE", 60),
  key: (req) => `write:${visitorKey(req)}`,
  message: "Too many changes in a short time. Please wait a minute and try again.",
});
app.use("/api", (req, res, next) => (["GET", "HEAD", "OPTIONS"].includes(req.method) ? next() : writeLimit(req, res, next)));
//Common routes
app.use("/api/auth", authRoutes);

//admin routes
app.use("/api/admin/product",adminProductRoutes);

app.use("/api/product",publicProductRoutes);



//
app.use("/api/admin/category", categoryRoutes);
app.use("/api/category", publicCategoryRoutes);


app.use("/api/order", orderRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/admin/dashboard", dashboardRoutes);

app.use("/api/cart", cartRoutes);
app.use("/api/wishlist", wishListRoutes);

app.use("/api/admin/coupon", couponRoutes);

app.use("/api/checkout", checkoutRoutes);

app.use("/api/admin/orders", adminOrderRoutes);

app.use("/api/admin/customers", customerRoutes);
app.use("/api/admin/reviews", adminReviewRoutes);
app.use("/api/reviews", reviewRoutes);

app.use("/api/admin/reports", reportRoutes);
app.use("/api/admin/notifications", notificationRoutes);
app.use("/api/admin/campaigns", campaignRoutes);
app.use("/api/marketing", marketingRoutes);

app.use("/api/settings", settingsRoutes);

app.use("/api/tracking", trackingRoutes);

// Uploaded files get random names and never change, so browsers can keep them.
app.use("/uploads", servePhotoSize, express.static(path.join(__dirname, "../uploads"), {
  maxAge: "30d",
  immutable: true,
  index: false,
  dotfiles: "deny",
}));

app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: "Not found." });
});

app.use(errorHandler);

module.exports = app;
