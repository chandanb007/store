const express = require("express");
const multer = require("multer");
const { auth } = require("../middleware/auth");
const controller = require("../controllers/returnController");

// Everyone's own returns. Photos stay in memory until the request is accepted.
const photos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 4, fields: 1, fieldSize: 20 * 1024 },
  fileFilter(req, file, done) {
    if (/^image\/(jpeg|png|webp|avif|gif)$/.test(file.mimetype)) return done(null, true);
    return done(Object.assign(new Error("Only JPG, PNG, WebP, GIF or AVIF photos can be added."), { code: "UNSUPPORTED_FILE" }));
  },
}).array("photos", 4);

const router = express.Router();
router.param("id", require("../middleware/numericId"));
router.use(auth);
router.post("/order/:id", photos, controller.create);
router.post("/:id/cancel", controller.cancel);
router.get("/:id/photos/:index", controller.photo);
router.get("/:id/credit-note", controller.creditNote);

module.exports = router;
