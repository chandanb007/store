const express = require("express");
const wishListController = require("../controllers/wishListController.js");
const { auth, allowRoles } = require("../middleware/auth.js");
const validate = require("../middleware/validate");
const { addToWishListSchema } = require("../validators/wishListValidator");

const router = express.Router();

// Public: prices and stock for a signed-out shopper's list. Nothing is stored.
router.get("/details", wishListController.getDetails);

router.use(auth, allowRoles("CUSTOMER", "STAFF", "ADMIN"));
router.get("/", wishListController.getWishList);
router.post("/", validate(addToWishListSchema), wishListController.addItems);
router.delete("/:variantId", wishListController.removeItem);

module.exports = router;
