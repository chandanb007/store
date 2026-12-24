const express = require("express");
const { auth, allowRoles } = require("../../middleware/auth");
const { success } = require("../../helpers/apiResponse");
const seo = require("../../services/seo/seoService");

const handle = (message, run) => async (req, res, next) => {
  try {
    return success(res, message, await run(req));
  } catch (error) {
    return next(error);
  }
};
const router = express.Router();
// The owner only: this can take the whole store off Google.
router.use(auth, allowRoles("ADMIN"));
router.get("/", handle(null, () => seo.overview()));
router.put("/", handle("Saved.", (req) => seo.save(req.body)));

module.exports = router;
