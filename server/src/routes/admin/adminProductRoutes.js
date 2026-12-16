const { createUploader } = require("../../middleware/uploader.js");
const checkImages = require("../../middleware/checkImages.js");

const productUpload = createUploader("products");
const express = require("express");
const router = express.Router();
router.param("id", require("../../middleware/numericId"));

const productController = require("../../controllers/productController.js");
const { auth, allowRoles } = require("../../middleware/auth.js");

//public endpoint
router.get("/", auth,allowRoles("ADMIN"),productController.getProducts);
router.get("/:id", auth, allowRoles("ADMIN"), productController.getProductById);
//admin only endpoints
// Check the login before multer saves any uploaded file to disk.
router.post(
  "/",
  auth,
  allowRoles("ADMIN"),
  productUpload.any(),
  checkImages,
  productController.createProduct, // fields are checked in productService
);

router.post(
  "/:id",
  auth,
  allowRoles("ADMIN"),
  productUpload.any(),
  checkImages,
  productController.updateProduct,
);

router.delete(
  "/:id",
  auth,
  allowRoles("ADMIN"),
  productController.deleteProduct,
);
router.put(
  "/:id/restore",
  auth,
  allowRoles("ADMIN"),
  productController.restoreProduct,
);
router.get(
  "/:id/inventory",
  auth,
  allowRoles("ADMIN"),
  productController.inventoryHistory,
);

module.exports = router;
