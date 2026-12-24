const express = require("express");
const router = express.Router();
router.param("id", require("../middleware/numericId"));
const validate = require("../middleware/validate");
const {auth,allowRoles} = require("../middleware/auth")
const orderController = require("../controllers/orderController")

router.get("/", auth, allowRoles("CUSTOMER", "STAFF", "ADMIN"), orderController.getUserOrders);
router.get("/:id", auth, allowRoles("CUSTOMER", "STAFF", "ADMIN"), orderController.getOrderById);
router.get("/details/:orderNumber", auth, allowRoles("CUSTOMER", "STAFF", "ADMIN"), orderController.getOrderByOrderNumber);

router.patch(
  "/:id/status",
  auth,
  allowRoles("CUSTOMER", "STAFF", "ADMIN"), // only ever the user's own order
  orderController.cancelOrder,
);
router.get(
  "/:id/invoice",
  auth,
  allowRoles("CUSTOMER", "STAFF", "ADMIN"),
  orderController.getOrderInvoice,
);


module.exports = router;