const express = require("express");
const router = express.Router();
router.param("id", require("../../middleware/numericId"));
const { auth, allowArea } = require("../../middleware/auth");
const { uploadPicture } = require("../../services/pictureService");
const customerController = require("../../controllers/customerController");

router.use(auth);
// Choosing who a coupon is for needs a short search, not the customer list.
router.get("/find", allowArea("customers", "coupons"), customerController.findCustomers);
router.use(allowArea("customers"));

router.get("/", customerController.getCustomers);
router.get("/:id", customerController.getCustomer);
router.patch("/:id/status", customerController.setCustomerStatus);
router.post("/:id/photo", uploadPicture, customerController.setPhoto);
router.delete("/:id/photo", customerController.removePhoto);

module.exports = router;
