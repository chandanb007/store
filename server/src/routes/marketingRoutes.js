const express = require("express");
const { auth } = require("../middleware/auth");
const controller = require("../controllers/campaignController");

const router = express.Router();

// No sign-in needed: the signed token in the link says who is asking.
// Only POST changes anything, so programs that open links in emails can't
// unsubscribe people by accident.
router.post("/unsubscribe", controller.unsubscribe);
router.post("/unsubscribe/one-click", controller.unsubscribe);
router.get("/preferences", auth, controller.getPreferences);
router.put("/preferences", auth, controller.savePreferences);

module.exports = router;
