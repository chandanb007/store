const express = require("express");
const router = express.Router();
const publicProductController = require("../../controllers/public/productController");

router.get("/",publicProductController.getPublicProducts);
router.get("/:key", publicProductController.getPublicProduct); // slug or id

module.exports = router;
