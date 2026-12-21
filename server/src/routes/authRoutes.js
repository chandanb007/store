const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");
const { auth } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { rateLimit } = require("../middleware/security");
const { registerSchema, loginSchema, updateMeSchema, changePasswordSchema } = require("../validators/authValidator");

// Slow down password guessing: 10 failed tries per email and 30 per network
// address every 15 minutes. Successful sign-ins don't count.
const loginLimitByEmail = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  key: (req) => `login:${String(req.body?.email ?? "").trim().toLowerCase()}`,
  skipSuccessful: true,
  message: "Too many sign-in attempts. Please wait 15 minutes and try again.",
});
const loginLimitByIp = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  key: (req) => `login-ip:${req.ip}`,
  skipSuccessful: true,
  message: "Too many sign-in attempts. Please wait 15 minutes and try again.",
});
const registerLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  key: (req) => `register:${req.ip}`,
  message: "Too many accounts created from this network. Please try again later.",
});

router.post("/register", registerLimit, validate(registerSchema), authController.register);
router.post("/", loginLimitByIp, validate(loginSchema), loginLimitByEmail, authController.login);

router.get("/me", auth, authController.me);
router.patch("/me", auth, validate(updateMeSchema), authController.updateMe);
// Wrong current passwords count toward the limit, so it can't be guessed.
const passwordLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  key: (req) => `password:${req.user.userId}`,
  skipSuccessful: true,
  message: "Too many attempts. Please wait 15 minutes and try again.",
});
router.post("/password", auth, passwordLimit, validate(changePasswordSchema), authController.changePassword);

module.exports = router;
