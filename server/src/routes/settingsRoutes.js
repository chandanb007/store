const express = require("express");
const router = express.Router();
const { auth, allowArea } = require("../middleware/auth");
const settingsController = require("../controllers/settingsController");

// Everyone (the storefront) reads the theme; only admins change it.
router.get("/theme", settingsController.getTheme);
router.put("/theme", auth, allowArea("theme"), settingsController.saveTheme);
router.delete("/theme", auth, allowArea("theme"), settingsController.resetTheme);

module.exports = router;
