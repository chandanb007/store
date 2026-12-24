/*
 * Who may use each endpoint. Written by hand, not read from the code: a
 * mistake in the code, or a new endpoint missing here, fails access.test.js.
 *
 * public      anyone
 * signed-in   any account (only ever their own things)
 * owner       the owner only
 * otherwise   the owner, and staff with one of these areas
 */
const RULES = {
  "/api/payments/webhook": { public: ["POST"] }, // checked by its signature
  "/api/auth": {
    public: ["POST /register", "POST", "POST /forgot-password", "POST /reset-password"],
    "signed-in": ["GET /me", "PATCH /me", "POST /me/photo", "DELETE /me/photo", "POST /password"],
  },
  "/api/product": { public: ["GET", "GET /:key"] },
  "/api/category": { public: ["GET"] },
  "/api/policies": { public: ["GET", "GET /:key"] },
  "/api/reviews": {
    public: ["GET /recent", "GET /product/:productId"],
    "signed-in": ["GET /product/:productId/mine", "PUT /product/:productId/mine", "DELETE /product/:productId/mine"],
  },
  "/api/marketing": { public: ["POST /unsubscribe", "POST /unsubscribe/one-click"], "signed-in": ["GET /preferences", "PUT /preferences"] },
  "/api/tracking": { public: ["GET /:orderNumber"] }, // needs the code in the link, or an account
  "/api/seo": { public: ["GET"] },
  "/api/admin/seo": { owner: ["GET", "PUT"] },
  "/api/settings": { public: ["GET /theme"], theme: ["PUT /theme", "DELETE /theme"] },
  "/api/order": { "signed-in": ["GET", "GET /:id", "GET /details/:orderNumber", "PATCH /:id/status", "GET /:id/invoice"] },
  "/api/addresses": { "signed-in": ["POST", "GET", "PUT /:id", "DELETE /:id"] },
  "/api/cart": { "signed-in": ["POST", "GET", "POST /coupon", "DELETE /coupon", "PATCH /:id", "DELETE /:id", "DELETE"] },
  "/api/wishlist": { public: ["GET /details"], "signed-in": ["GET", "POST", "DELETE /:variantId"] },
  "/api/checkout": { "signed-in": ["GET", "POST"] },
  "/api/payments": { "signed-in": ["GET /:orderNumber", "POST /:orderNumber/start", "POST /:orderNumber/confirm"] },
  "/api/returns": { "signed-in": ["POST /order/:id", "POST /:id/cancel", "GET /:id/photos/:index", "GET /:id/credit-note"] },
  "/api/admin/product": {
    products: ["GET", "GET /options", "GET /:id", "POST /import/check", "POST /import", "POST /import/photos", "POST /bulk", "POST /:id/quick", "POST", "POST /:id", "DELETE /:id", "PUT /:id/restore", "GET /:id/inventory"],
  },
  "/api/admin/category": { products: ["GET", "GET /:id", "POST", "PUT /:id", "DELETE /:id", "GET /:id/products", "POST /:id/status", "PUT /:id/restore"] },
  "/api/admin/dashboard": { reports: ["GET", "GET /goal", "PUT /goal"] },
  "/api/admin/reports": { reports: ["GET /:type"] },
  "/api/admin/coupon": { coupons: ["POST", "POST /:id/users", "GET /:id", "GET", "PUT /:id", "PUT /:id/status", "DELETE /:id"] },
  "/api/admin/payments": { owner: ["GET /settings", "PUT /settings"], orders: ["POST /refunds/:id/retry", "POST /refunds/:id/paid"] },
  "/api/admin/orders": { orders: ["GET", "GET /:id", "PATCH /:id", "PATCH /:id/status"] },
  "/api/admin/returns": { orders: ["GET", "GET /count", "POST /:id/approve", "POST /:id/reject", "POST /:id/receive", "POST /:id/refund"] },
  "/api/admin/customers": { "customers,coupons": ["GET /find"], customers: ["GET", "GET /:id", "PATCH /:id/status", "POST /:id/photo", "DELETE /:id/photo"] },
  "/api/admin/reviews": { reviews: ["GET", "PATCH /:id"] },
  "/api/admin/campaigns": {
    messages: ["GET", "POST", "POST /audience", "POST /preview", "POST /test", "GET /:id", "PUT /:id", "DELETE /:id", "GET /:id/recipients", "POST /:id/send", "POST /:id/pause", "POST /:id/resume", "POST /:id/cancel", "POST /:id/retry-failed"],
  },
  "/api/admin/notifications": {
    owner: ["GET", "PUT /channels", "PUT /sms/provider", "POST /sms/provider/test", "PUT /sms/templates/:event", "POST /sms/templates/:event/reset", "POST /sms/templates/:event/test", "PUT /provider", "POST /provider/test", "PUT /templates/:event", "POST /templates/:event/reset", "POST /templates/:event/preview", "POST /templates/:event/test"],
  },
  "/api/admin/staff": { owner: ["GET", "POST", "PUT /:id", "PATCH /:id/status", "POST /:id/invite", "DELETE /:id"] },
  "/api/admin/policies": { owner: ["GET", "PUT /details", "POST /publish", "PUT /:key", "DELETE /:key/published"] },
  "/api/admin/tests": { owner: ["GET /enabled", "GET", "POST /run", "POST /stop"] }, // only with DEV_MODE
  "/api/admin/backups": { owner: ["GET", "POST", "PUT /schedule", "GET /:name/download", "GET /:name/check", "POST /:name/restore", "DELETE /:name"] },
  "/api/admin/cache": { owner: ["GET", "POST /clear"] }, // only with DEV_MODE
  "/api/admin/business": { owner: ["GET", "PUT /details", "PUT /categories"] },
};

/** [{ route: "GET /api/cart/:id", method, path, access }] */
const ENDPOINTS = Object.entries(RULES).flatMap(([prefix, groups]) =>
  Object.entries(groups).flatMap(([access, list]) => list.map((entry) => {
    const [method, rest = ""] = entry.split(" ");
    return { route: `${method} ${prefix}${rest}`, method, path: `${prefix}${rest}`, access };
  })));

module.exports = { ENDPOINTS };
