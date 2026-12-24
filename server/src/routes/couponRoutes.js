const express = require("express");
const router = express.Router();
router.param("id", require("../middleware/numericId"));

const {auth,allowArea} = require("../middleware/auth")
const couponController =  require('../controllers/couponController');
const validate = require("../middleware/validate");
const { createCouponSchema, updateCouponSchema, assignCouponSchema, couponStatusSchema } = require("../validators/couponSchema");

//admin endpoints
router.post("/", auth, allowArea("coupons"), validate(createCouponSchema), couponController.addCoupon);
router.post("/:id/users",auth,allowArea("coupons"), validate(assignCouponSchema), couponController.assignCouponToUsers);

router.get("/:id",auth,allowArea("coupons"), couponController.getCouponById);
router.get("/",auth,allowArea("coupons"), couponController.getCoupons);

router.put("/:id",auth,allowArea("coupons"), validate(updateCouponSchema), couponController.updateCoupon);
router.put("/:id/status",auth,allowArea("coupons"), validate(couponStatusSchema), couponController.enableOrDisableCoupon);
router.delete("/:id",auth,allowArea("coupons"), couponController.deleteCoupon);


module.exports = router;