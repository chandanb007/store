const express = require("express");
const router = express.Router();
const { auth } = require("../middleware/auth");
const { rateLimit } = require("../middleware/security");
const { isTrackingCode } = require("../helpers/trackingLink");
const { getTracking } = require("../services/trackingService");
const { success } = require("../helpers/apiResponse");
const AppError = require("../utils/appError");

const failedLookups = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skipSuccessful: true,
  message: "Too many lookups. Please wait 15 minutes and try again.",
});

// Opened by the invoice's QR link (?t=code) without signing in, or by a
// signed-in shopper for their own order (admins: any order).
const canTrack = (req, res, next) => {
  if (isTrackingCode(req.params.orderNumber, req.query.t)) return next();
  if (req.headers.authorization) return auth(req, res, next);
  next(new AppError("We couldn't find that order. Check the link or sign in to see your orders.", 404));
};

router.get("/:orderNumber", failedLookups, canTrack, async (req, res, next) => {
  try {
    const tracking = await getTracking(req.params.orderNumber, req.user ?? null);
    res.setHeader("Cache-Control", "private, no-store");
    return success(res, null, tracking);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
