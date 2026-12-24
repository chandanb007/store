const { createUploader } = require("../../middleware/uploader.js");
const checkImages = require("../../middleware/checkImages.js");

const productUpload = createUploader("products");
const multer = require("multer");
const express = require("express");
const router = express.Router();
router.param("id", require("../../middleware/numericId"));

const productController = require("../../controllers/productController.js");
const { auth, allowArea } = require("../../middleware/auth.js");

//public endpoint
router.get("/", auth,allowArea("products"),productController.getProducts);
router.get("/options", auth, allowArea("products"), productController.getOptionNames);
router.get("/:id", auth, allowArea("products"), productController.getProductById);
//admin only endpoints
// A sheet arrives as text in a form: larger than the limit for JSON requests.
const sheet = multer({ limits: { fieldSize: 5 * 1024 * 1024, fields: 5, files: 0 } }).none();
router.post("/import/check", auth, allowArea("products"), sheet, productController.planImport);
router.post("/import", auth, allowArea("products"), sheet, productController.runImport);
router.post("/import/photos", auth, allowArea("products"), productUpload.any(), checkImages, productController.addPhotos);
router.post("/bulk", auth, allowArea("products"), productController.bulkUpdate);
router.post("/:id/quick", auth, allowArea("products"), productController.quickUpdate);
// Check the login before multer saves any uploaded file to disk.
router.post(
  "/",
  auth,
  allowArea("products"),
  productUpload.any(),
  checkImages,
  productController.createProduct, // fields are checked in productService
);

router.post(
  "/:id",
  auth,
  allowArea("products"),
  productUpload.any(),
  checkImages,
  productController.updateProduct,
);

router.delete(
  "/:id",
  auth,
  allowArea("products"),
  productController.deleteProduct,
);
router.put(
  "/:id/restore",
  auth,
  allowArea("products"),
  productController.restoreProduct,
);
router.get(
  "/:id/inventory",
  auth,
  allowArea("products"),
  productController.inventoryHistory,
);

module.exports = router;
