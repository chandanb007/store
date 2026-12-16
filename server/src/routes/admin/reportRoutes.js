const express = require("express");
const router = express.Router();
const { auth, allowRoles } = require("../../middleware/auth");
const reportController = require("../../controllers/reportController");

router.use(auth, allowRoles("ADMIN"));

// sales | products | inventory | customers | coupons | operations
// ?from=YYYY-MM-DD&to=YYYY-MM-DD&groupBy=day|week|month
router.get("/:type", reportController.getReport);

module.exports = router;
