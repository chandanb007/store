const express = require("express");
const router = express.Router();
router.param("id", require("../middleware/numericId"));
const cartController = require('../controllers/cartController')
const { auth, allowRoles } = require('../middleware/auth')
const validate = require('../middleware/validate')
const { addToCartSchema, updateCartItemSchema, couponCodeSchema } = require('../validators/cartValidator')

router.post("/", auth, allowRoles("CUSTOMER","ADMIN"), validate(addToCartSchema), cartController.createCart);
router.get("/", auth, allowRoles("CUSTOMER","ADMIN"), cartController.getCart);

router.post(
  "/coupon",
  auth,
  allowRoles("CUSTOMER","ADMIN"),
  validate(couponCodeSchema),
  cartController.applyCoupon,
);
router.delete(
  "/coupon",
  auth,
  allowRoles("CUSTOMER","ADMIN"),
  cartController.removeCoupon,
);

router.patch("/:id", auth, allowRoles("CUSTOMER","ADMIN"), validate(updateCartItemSchema), cartController.updateItem);
router.delete("/:id", auth, allowRoles("CUSTOMER","ADMIN"), cartController.deleteItem);

router.delete("/", auth, allowRoles("CUSTOMER","ADMIN"), cartController.clearCart);


module.exports = router;