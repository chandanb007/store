const express = require("express");
const { auth, allowRoles } = require("../../middleware/auth");
const { success } = require("../../helpers/apiResponse");
const tests = require("../../services/devTests/testRunner");

const router = express.Router();
router.use(auth, allowRoles("ADMIN"));
// Tells the admin panel whether to show the menu.
router.get("/enabled", (req, res) => success(res, null, { enabled: tests.isEnabled() }));
// Everything else doesn't exist unless DEV_MODE is on.
router.use((req, res, next) => (tests.isEnabled() ? next() : res.status(404).json({ success: false, message: "Developer mode is off." })));
router.get("/", (req, res) => success(res, null, tests.overview()));
router.post("/run", (req, res) => success(res, "The tests have started.", tests.start(req.body), 202));
router.post("/stop", (req, res) => success(res, "Stopping the tests.", tests.stop()));

module.exports = router;
