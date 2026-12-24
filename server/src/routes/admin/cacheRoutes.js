const express = require("express");
const { auth, allowRoles } = require("../../middleware/auth");
const { success } = require("../../helpers/apiResponse");
const { isEnabled } = require("../../services/devTests/testRunner");
const cache = require("../../services/cacheService");

const router = express.Router();
router.use(auth, allowRoles("ADMIN"));
// Doesn't exist unless DEV_MODE is on.
router.use((req, res, next) => (isEnabled() ? next() : res.status(404).json({ success: false, message: "Developer mode is off." })));
router.get("/", async (req, res) => success(res, null, await cache.overview()));
router.post("/clear", async (req, res) => {
  const result = await cache.clear(req.body?.caches);
  // Tells the browser to forget the photos and answers it kept from this server.
  if (req.body.caches.includes("browser")) res.setHeader("Clear-Site-Data", '"cache"');
  success(res, "Cleared.", result);
});

module.exports = router;
