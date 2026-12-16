const express = require("express");
const router = express.Router();
const { auth, allowRoles } = require("../middleware/auth");
const dashboardController = require("../controllers/dashboardController");

// Admin only: these figures are the store's private sales data.
router.use(auth, allowRoles("ADMIN"));

router.get("/", dashboardController.getOverview);
router.get("/goal", dashboardController.getGoal);
router.put("/goal", dashboardController.saveGoal);

module.exports = router;
