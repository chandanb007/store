const express = require("express");
const router = express.Router();
router.param("id", require("../../middleware/numericId"));
const {createCategorySchema,updateCategorySchema} = require("../../validators/categoryValidator.js");
const validate = require("../../middleware/validate.js");
const { uploadPicture } = require("../../services/pictureService.js");
const categoryController = require("../../controllers/categoryController.js");
const {auth,allowArea} = require("../../middleware/auth.js")

// Admin only: these show disabled and deleted categories.
// (The store uses the public /api/category route.)
router.get("/", auth, allowArea("products"), categoryController.getCategories);
router.get("/:id", auth, allowArea("products"), categoryController.getCategory);
// The form is sent as multipart, with the picture in "image".
router.post("/",auth, allowArea("products"), uploadPicture,validate(createCategorySchema),
    categoryController.createCategory);
router.put(
  "/:id",
  auth,
  allowArea("products"),
  uploadPicture,
  validate(updateCategorySchema),
  categoryController.updateCategory,
);
router.delete(
  "/:id",
  auth,
  allowArea("products"),
  categoryController.deleteCategory,
);

router.get(
  "/:id/products",
  auth,
  allowArea("products"),
  categoryController.getProductByCategory,
);
router.post(
  "/:id/status",
  auth,
  allowArea("products"),
  categoryController.updateCategoryStatus,
);

router.put(
  "/:id/restore",
  auth,
  allowArea("products"),
  categoryController.restoreCategory,
);



module.exports = router;