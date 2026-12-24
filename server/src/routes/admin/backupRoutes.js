const express = require("express");
const { auth, allowRoles } = require("../../middleware/auth");
const { success } = require("../../helpers/apiResponse");
const backups = require("../../services/backups/backupService");

const router = express.Router();
// The owner only: a backup holds every customer's details.
router.use(auth, allowRoles("ADMIN"));
router.get("/", async (req, res) => success(res, null, await backups.overview()));
router.post("/", async (req, res) => success(res, "The backup is ready.", await backups.backUpNow(), 201));
router.put("/schedule", async (req, res) => success(res, "Saved.", await backups.setSchedule(req.body)));
router.get("/:name/download", async (req, res, next) => {
  const file = await backups.find(req.params.name);
  res.download(file, req.params.name, { dotfiles: "allow", cacheControl: false, headers: { "Cache-Control": "private, no-store" } }, (error) => {
    if (error && !res.headersSent) next(error);
  });
});
router.get("/:name/check", async (req, res) => success(res, null, await backups.checkRestore(req.params.name, req.user.userId)));
router.post("/:name/restore", async (req, res) => success(res, "The backup is restored.", await backups.restore(req.params.name, req.user.userId, req.body?.confirm)));
router.delete("/:name", async (req, res) => success(res, "The backup was deleted.", await backups.remove(req.params.name)));

module.exports = router;
