const express = require("express");
const router = express.Router();
router.param("id", require("../middleware/numericId"));
const validate = require("../middleware/validate");
const { auth, allowArea } = require("../middleware/auth");
const adminOrderController = require("../controllers/adminOrderController");

router.get(
  "/",
  auth,
  allowArea("orders"),
  adminOrderController.getAllOrders,
);
router.get(
  "/:id",
  auth,
  allowArea("orders"),
  adminOrderController.getOrderById,
);

router.patch(
  "/:id",
  auth,
  allowArea("orders"),
  adminOrderController.updateOrder,
);
router.patch(
  "/:id/status",
  auth,
  allowArea("orders"),
  adminOrderController.updateStatus,
);

module.exports = router;
