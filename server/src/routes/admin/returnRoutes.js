const express = require("express");
const { auth, allowArea } = require("../../middleware/auth");
const controller = require("../../controllers/returnController");

const router = express.Router();
router.param("id", require("../../middleware/numericId"));
router.use(auth, allowArea("orders"));
router.get("/", controller.list);
router.get("/count", controller.count);
router.post("/:id/approve", controller.approve);
router.post("/:id/reject", controller.reject);
router.post("/:id/receive", controller.receive);
router.post("/:id/refund", controller.refund);

module.exports = router;
