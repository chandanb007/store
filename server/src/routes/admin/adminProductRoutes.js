const { createUploader } = require("../../middleware/uploader.js");
const checkImages = require("../../middleware/checkImages.js");

const productUpload = createUploader("products");
const multer = require("multer");
const express = require("express");
const router = express.Router();
router.param("id", require("../../middleware/numericId"));

const productController = require("../../controllers/productController.js");
const { auth, allowRoles } = require("../../middleware/auth.js");

//public endpoint
router.get("/", auth,allowRoles("ADMIN"),productController.getProducts);
router.get("/options", auth, allowRoles("ADMIN"), productController.getOptionNames);
router.get("/:id", auth, allowRoles("ADMIN"), productController.getProductById);
//admin only endpoints
// A sheet arrives as text in a form: larger than the limit for JSON requests.
const sheet = multer({ limits: { fieldSize: 5 * 1024 * 1024, fields: 5, files: 0 } }).none();
router.post("/import/check", auth, allowRoles("ADMIN"), sheet, productController.planImport);
router.post("/import", auth, allowRoles("ADMIN"), sheet, productController.runImport);
router.post("/import/photos", auth, allowRoles("ADMIN"), productUpload.any(), checkImages, productController.addPhotos);
router.post("/bulk", auth, allowRoles("ADMIN"), productController.bulkUpdate);
router.post("/:id/quick", auth, allowRoles("ADMIN"), productController.quickUpdate);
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
