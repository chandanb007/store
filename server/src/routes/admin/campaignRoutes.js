const express = require("express");
const { rateLimit } = require("../../middleware/security");
const { auth, allowArea } = require("../../middleware/auth");
const controller = require("../../controllers/campaignController");

const router = express.Router();
router.param("id", require("../../middleware/numericId"));
router.use(auth, allowArea("messages"));

const tests = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  key: (req) => `campaign-test:${req.user.userId}`,
  message: "Too many tests in a short time. Please wait a minute and try again.",
});

router.get("/", controller.list);
router.post("/", controller.create);
router.post("/audience", controller.audience);
router.post("/preview", controller.preview);
router.post("/test", tests, controller.sendTest);
router.get("/:id", controller.get);
router.put("/:id", controller.update);
router.delete("/:id", controller.remove);
router.get("/:id/recipients", controller.recipients);
router.post("/:id/send", controller.send);
router.post("/:id/pause", controller.pause);
router.post("/:id/resume", controller.resume);
router.post("/:id/cancel", controller.cancel);
router.post("/:id/retry-failed", controller.retryFailed);

module.exports = router;
