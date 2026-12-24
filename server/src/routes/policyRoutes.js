const express = require("express");
const controller = require("../controllers/policyController");

// For everyone: only pages the owner has published.
const router = express.Router();
router.get("/", controller.listPublished);
router.get("/:key", controller.getPublished);

module.exports = router;
