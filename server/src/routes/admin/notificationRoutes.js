const express = require("express");
const { rateLimit } = require("../../middleware/security");
const { auth, allowRoles } = require("../../middleware/auth");
const controller = require("../../controllers/notificationController");

const router = express.Router();
router.use(auth, allowRoles("ADMIN"));

// Sending and connecting reach the mail or SMS provider: a few per minute is plenty.
const outbound = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  key: (req) => `notify-out:${req.user.userId}`,
  message: "Too many tests in a short time. Please wait a minute and try again.",
});

router.get("/", controller.overview);
router.put("/channels", controller.saveChannels);
router.put("/sms/provider", controller.saveSmsProvider);
router.post("/sms/provider/test", outbound, controller.testSmsProvider);
router.put("/sms/templates/:event", controller.saveSmsTemplate);
router.post("/sms/templates/:event/reset", controller.resetSmsTemplate);
router.post("/sms/templates/:event/test", outbound, controller.sendTestSms);
router.put("/provider", controller.saveProvider);
router.post("/provider/test", outbound, controller.testConnection);
router.put("/templates/:event", controller.saveTemplate);
router.post("/templates/:event/reset", controller.resetTemplate);
router.post("/templates/:event/preview", controller.preview);
router.post("/templates/:event/test", outbound, controller.sendTest);

module.exports = router;
