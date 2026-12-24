const express = require("express");
const router = express.Router();
const { auth, allowRoles } = require("../middleware/auth");
const checkoutController = require("../controllers/checkoutController");

// Signed-in shoppers only.
router.get("/", auth, allowRoles("CUSTOMER", "STAFF", "ADMIN"), checkoutController.summary);
router.post("/", auth, allowRoles("CUSTOMER", "STAFF", "ADMIN"), checkoutController.checkout);

module.exports = router;
