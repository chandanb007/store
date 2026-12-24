const express = require("express");
const { success } = require("../helpers/apiResponse");
const seo = require("../services/seo/seoService");

// Public: what search engines may know about a page, e.g. ?path=/product/brass-lamp
const router = express.Router();
router.get("/", async (req, res, next) => {
  try {
    const { content, ...page } = await seo.describePage(String(req.query.path ?? "/").slice(0, 2000));
    return success(res, null, page);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
