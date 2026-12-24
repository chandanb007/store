const express = require("express");
const { auth, allowRoles } = require("../middleware/auth");
const { success } = require("../helpers/apiResponse");
const online = require("../services/payments/onlinePayment");

const handle = (run) => async (req, res, next) => {
  try {
    return success(res, null, await run(req));
  } catch (error) {
    return next(error);
  }
};
const router = express.Router();
// Only ever the user's own orders.
router.use(auth, allowRoles("CUSTOMER", "STAFF", "ADMIN"));
router.get("/:orderNumber", handle((req) => online.status(req.params.orderNumber, req.user.userId)));
router.post("/:orderNumber/start", handle((req) => online.start(req.params.orderNumber, req.user.userId)));
router.post("/:orderNumber/confirm", handle((req) => online.confirm(req.params.orderNumber, req.user.userId, req.body)));

/** Razorpay's messages. No login: the signature is checked. Needs the raw body. */
const webhook = [
  express.raw({ type: () => true, limit: "500kb" }),
  async (req, res, next) => {
    try {
      await online.webhook(req.body, req.get("X-Razorpay-Signature"));
      return res.json({ success: true });
    } catch (error) {
      return next(error);
    }
  },
];

module.exports = { router, webhook };
