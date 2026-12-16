const express = require("express");
const router = express.Router();
router.param("id", require("../../middleware/numericId"));
const {createCategorySchema,updateCategorySchema} = require("../../validators/categoryValidator.js");
const validate = require("../../middleware/validate.js");
const  {createUploader} =  require("../../middleware/uploader.js");
const upload = createUploader("category");
const categoryController = require("../../controllers/categoryController.js");
const {auth,allowRoles} = require("../../middleware/auth.js")

// Admin only: these show disabled and deleted categories.
// (The store uses the public /api/category route.)
router.get("/", auth, allowRoles("ADMIN"), categoryController.getCategories);
router.get("/:id", auth, allowRoles("ADMIN"), categoryController.getCategory);
// The form is sent as multipart without files; upload.none() parses it.
router.post("/",auth, allowRoles("ADMIN"), upload.none(),validate(createCategorySchema),
    categoryController.createCategory);
router.put(
  "/:id",
  auth,
  allowRoles("ADMIN"),
  validate(updateCategorySchema),
  categoryController.updateCategory,
);
router.delete(
  "/:id",
  auth,
  allowRoles("ADMIN"),
  categoryController.deleteCategory,
);

router.get(
  "/:id/products",
  auth,
  allowRoles("ADMIN"),
  categoryController.getProductByCategory,
);
router.post(
  "/:id/status",
  auth,
  allowRoles("ADMIN"),
  categoryController.updateCategoryStatus,
);

router.put(
  "/:id/restore",
  auth,
  allowRoles("ADMIN"),
  categoryController.restoreCategory,
);



module.exports = router;