const express = require("express");
const { auth, allowRoles } = require("../../middleware/auth");
const validate = require("../../middleware/validate");
const { addStaffSchema, updateStaffSchema, staffStatusSchema } = require("../../validators/staffValidator");
const controller = require("../../controllers/staffController");

const router = express.Router();
router.param("id", require("../../middleware/numericId"));
// The owner only: staff who could edit accounts could give themselves more access.
router.use(auth, allowRoles("ADMIN"));

router.get("/", controller.list);
router.post("/", validate(addStaffSchema), controller.add);
router.put("/:id", validate(updateStaffSchema), controller.update);
router.patch("/:id/status", validate(staffStatusSchema), controller.setEnabled);
router.post("/:id/invite", controller.invite);
router.delete("/:id", controller.remove);

module.exports = router;
