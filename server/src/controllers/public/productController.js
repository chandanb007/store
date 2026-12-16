const productService = require("../../services/productService");
const { success } = require("../../helpers/apiResponse");

const getPublicProducts = async (req, res, next) => {
  try {
    const result = await productService.getShopProducts(req.query);
    return success(res, "Products fetched successfully.", result, 200);
  } catch (error) {
    next(error);
  }
};

const getPublicProduct = async (req, res, next) => {
  try {
    const product = await productService.getPublicProduct(req.params.key);
    return success(res, "Product fetched successfully.", product, 200);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPublicProduct,
  getPublicProducts,
};
