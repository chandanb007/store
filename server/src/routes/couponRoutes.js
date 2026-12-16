const express = require("express");
const router = express.Router();
router.param("id", require("../middleware/numericId"));

const {auth,allowRoles} = require("../middleware/auth")
const couponController =  require('../controllers/couponController');
const validate = require("../middleware/validate");
const { createCouponSchema, updateCouponSchema, assignCouponSchema, couponStatusSchema } = require("../validators/couponSchema");

//admin endpoints
router.post("/", auth, allowRoles("ADMIN"), validate(createCouponSchema), couponController.addCoupon);
router.post("/:id/users",auth,allowRoles("ADMIN"), validate(assignCouponSchema), couponController.assignCouponToUsers);

router.get("/:id",auth,allowRoles("ADMIN"), couponController.getCouponById);
router.get("/",auth,allowRoles("ADMIN"), couponController.getCoupons);

router.put("/:id",auth,allowRoles("ADMIN"), validate(updateCouponSchema), couponController.updateCoupon);
router.put("/:id/status",auth,allowRoles("ADMIN"), validate(couponStatusSchema), couponController.enableOrDisableCoupon);
router.delete("/:id",auth,allowRoles("ADMIN"), couponController.deleteCoupon);


module.exports = router;