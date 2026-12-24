const express = require("express");
const router = express.Router();
router.param("id", require("../middleware/numericId"));
const {auth, allowRoles} = require('../middleware/auth')
const addressController = require("../controllers/addressController")
const {createAddressSchema,updateAddressSchema,deleteAddressSchema} = require("../validators/addressValidator");
const validate = require("../middleware/validate");

router.post("/",auth, allowRoles("CUSTOMER", "STAFF", "ADMIN"),validate(createAddressSchema),addressController.createAddress);
router.get("/", auth, allowRoles("CUSTOMER", "STAFF", "ADMIN"), addressController.getAddresses);
router.put("/:id",auth,allowRoles("CUSTOMER", "STAFF", "ADMIN"),validate(updateAddressSchema),addressController.updateAddress);
// The id is in the URL; there is no body to validate.
router.delete("/:id",auth,allowRoles("CUSTOMER", "STAFF", "ADMIN"),addressController.deleteAddress);


module.exports = router;