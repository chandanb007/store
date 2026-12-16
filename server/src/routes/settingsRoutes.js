const express = require("express");
const router = express.Router();
const { auth, allowRoles } = require("../middleware/auth");
const settingsController = require("../controllers/settingsController");

// Everyone (the storefront) reads the theme; only admins change it.
router.get("/theme", settingsController.getTheme);
router.put("/theme", auth, allowRoles("ADMIN"), settingsController.saveTheme);
router.delete("/theme", auth, allowRoles("ADMIN"), settingsController.resetTheme);

module.exports = router;
