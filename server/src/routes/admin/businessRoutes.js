const express = require("express");
const { auth, allowRoles } = require("../../middleware/auth");
const { success } = require("../../helpers/apiResponse");
const business = require("../../services/businessService");

const handle = (message, run) => async (req, res, next) => {
  try {
    return success(res, message, await run(req));
  } catch (error) {
    return next(error);
  }
};
const router = express.Router();
// The owner only: these details are on every invoice.
router.use(auth, allowRoles("ADMIN"));
router.get("/", handle(null, () => business.overview()));
router.put("/details", handle("Details saved.", (req) => business.saveDetails(req.body)));
router.put("/categories", handle("GST saved.", (req) => business.saveCategories(req.body?.categories)));

module.exports = router;
