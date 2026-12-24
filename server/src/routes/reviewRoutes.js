const express = require("express");
const { auth, allowRoles } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { reviewSchema } = require("../validators/reviewValidator");
const reviewController = require("../controllers/reviewController");

const router = express.Router();
const shopper = [auth, allowRoles("CUSTOMER", "STAFF", "ADMIN")];

router.get("/recent", reviewController.getRecent); // public
router.get("/product/:productId", reviewController.getProductReviews); // public
router.get("/product/:productId/mine", shopper, reviewController.getMine);
router.put("/product/:productId/mine", shopper, validate(reviewSchema), reviewController.saveMine);
router.delete("/product/:productId/mine", shopper, reviewController.deleteMine);

module.exports = router;
