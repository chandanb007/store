const express = require("express");
const { auth, allowRoles } = require("../../middleware/auth");
const controller = require("../../controllers/policyController");

const router = express.Router();
// The owner only: these pages are promises the business has to keep.
router.use(auth, allowRoles("ADMIN"));

router.get("/", controller.overview);
router.put("/details", controller.saveAnswers);
router.post("/publish", controller.publish);
router.put("/:key", controller.saveText);
router.delete("/:key/published", controller.unpublish);

module.exports = router;
