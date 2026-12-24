const express = require("express");
const { auth, allowArea, allowRoles } = require("../../middleware/auth");
const { success } = require("../../helpers/apiResponse");
const settings = require("../../services/payments/paymentSettings");
const refunds = require("../../services/payments/refunds");

const handle = (message, run) => async (req, res, next) => {
  try {
    return success(res, message, await run(req));
  } catch (error) {
    return next(error);
  }
};
const router = express.Router();
router.param("id", require("../../middleware/numericId"));
router.use(auth);
// The owner only: these keys decide where the money goes.
router.get("/settings", allowRoles("ADMIN"), handle(null, () => settings.overview()));
router.put("/settings", allowRoles("ADMIN"), handle("Payment settings saved.", (req) => settings.save(req.body)));
router.post("/refunds/:id/retry", allowArea("orders"), handle("Refund sent.", (req) => refunds.resolve(req.params.id, "retry")));
router.post("/refunds/:id/paid", allowArea("orders"), handle("Recorded as paid.", (req) => refunds.resolve(req.params.id, "paid")));

module.exports = router;
