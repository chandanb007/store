const express = require("express");
const router = express.Router();
const { auth, allowArea } = require("../middleware/auth");
const dashboardController = require("../controllers/dashboardController");

// These figures are the store's private sales data.
router.use(auth, allowArea("reports"));

router.get("/", dashboardController.getOverview);
router.get("/goal", dashboardController.getGoal);
router.put("/goal", dashboardController.saveGoal);

module.exports = router;
