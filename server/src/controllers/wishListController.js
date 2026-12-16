const wishListService = require("../services/wishListService");
const { success } = require("../helpers/apiResponse");
const AppError = require("../utils/appError.js");

const toId = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError("Invalid product option.", 400);
  return id;
};

const getWishList = async (req, res, next) => {
  try {
    return success(res, "Wishlist fetched successfully.", await wishListService.getWishList(req.user.userId), 200);
  } catch (error) {
    next(error);
  }
};

const addItems = async (req, res, next) => {
  try {
    const items = await wishListService.addItems(req.user.userId, req.body.variantIds);
    return success(res, "Saved to your wishlist.", items, 200);
  } catch (error) {
    next(error);
  }
};

const removeItem = async (req, res, next) => {
  try {
    const items = await wishListService.removeItem(req.user.userId, toId(req.params.variantId));
    return success(res, "Removed from your wishlist.", items, 200);
  } catch (error) {
    next(error);
  }
};

const getDetails = async (req, res, next) => {
  try {
    const ids = String(req.query.variantIds ?? "").split(",").filter(Boolean);
    const items = await wishListService.getDetails(ids.slice(0, wishListService.MAX_ITEMS).map(toId));
    return success(res, "Wishlist details fetched successfully.", items, 200);
  } catch (error) {
    next(error);
  }
};

module.exports = { getWishList, addItems, removeItem, getDetails };
