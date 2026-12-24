const express = require("express");
const router = express.Router();
const { auth, allowArea } = require("../../middleware/auth");
const reportController = require("../../controllers/reportController");

router.use(auth, allowArea("reports"));

// sales | products | inventory | customers | coupons | operations
// ?from=YYYY-MM-DD&to=YYYY-MM-DD&groupBy=day|week|month
router.get("/:type", reportController.getReport);

module.exports = router;
