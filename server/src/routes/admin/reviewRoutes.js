const express = require("express");
const { auth, allowRoles } = require("../../middleware/auth");
const validate = require("../../middleware/validate");
const { visibilitySchema } = require("../../validators/reviewValidator");
const reviewController = require("../../controllers/reviewController");

const router = express.Router();
router.use(auth, allowRoles("ADMIN"));

router.get("/", reviewController.getReviews);
router.patch("/:id", validate(visibilitySchema), reviewController.setHidden);

module.exports = router;
