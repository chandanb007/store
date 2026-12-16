const express = require("express");
const router = express.Router();
const { auth, allowRoles } = require("../../middleware/auth");
const customerController = require("../../controllers/customerController");

router.use(auth, allowRoles("ADMIN"));

router.get("/", customerController.getCustomers);
router.get("/:id", customerController.getCustomer);
router.patch("/:id/status", customerController.setCustomerStatus);

module.exports = router;
