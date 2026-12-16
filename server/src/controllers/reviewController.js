const { success } = require("../helpers/apiResponse");
const reviewService = require("../services/reviewService");

// Runs a service call, sending what it returns or passing its error on.
const handle = (work, message = null) => async (req, res, next) => {
  try {
    return success(res, message, await work(req), 200);
  } catch (error) {
    next(error);
  }
};
const userId = (req) => Number(req.user.userId);

module.exports = {
  getRecent: handle(() => reviewService.getRecent()),
  getProductReviews: handle((req) => reviewService.getProductReviews(req.params.productId, req.query)),
  getMine: handle((req) => reviewService.getMine(userId(req), req.params.productId)),
  saveMine: handle((req) => reviewService.saveMine(userId(req), req.params.productId, req.body), "Your review has been saved."),
  deleteMine: handle((req) => reviewService.deleteMine(userId(req), req.params.productId), "Your review has been deleted."),
  getReviews: handle((req) => reviewService.getReviews(req.query)),
  setHidden: handle((req) => reviewService.setHidden(req.params.id, req.body.isHidden), "Review updated."),
};
