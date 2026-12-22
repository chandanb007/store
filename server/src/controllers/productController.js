const productService = require("../services/productService");
const importService = require("../services/productImportService");
const fs = require("fs/promises");
const {success} = require("../helpers/apiResponse");
const isAdmin = true;
const getProducts = async (req, res) => {
  try {
    const result = await productService.getProducts(req.query,isAdmin);
    return success(res, "Products fetched successfully.",result, 200);
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch products",
    });
  }
};

const createProduct = async (req, res, next) => {
  try {
    const product = await productService.createProduct(req.body, req.files);

    return success(res, "Product created", product, 201);
  } catch (error) {
    if (req.files && req.files.length > 0) {
      await Promise.all(req.files.map((file) => fs.unlink(file.path).catch(() => {})));
    }
    next(error);
  }
};
const getProductById = async (req, res) => {
  const product = await productService.getProductById(req.params.id);
  return success(res, "Product fetched successfully.", product, 200);
};

const deleteProduct = async (req, res) => {
  const response = await productService.deleteProduct(req.params.id);
  return success(res, "Product deleted successfully.", response, 200);
};
const restoreProduct = async (req, res) => {
  const response = await productService.restoreProduct(req.params.id);
  return success(res, "Product restored successfully.", response, 200);
};
const updateProduct = async (req, res, next) => {
  try {
    const response = await productService.updateProduct(
      req.params.id,
      req.body,
      req.files,
    );
    return success(res, "Product updated successfully.", response, 200);
  } catch (error) {
    // The save failed, so the files uploaded with it are not used anywhere.
    if (req.files && req.files.length > 0) {
      await Promise.all(req.files.map((file) => fs.unlink(file.path).catch(() => {})));
    }
    next(error);
  }
};
const inventoryHistory = async(req,res,next) => {
  const response = await productService.inventoryHistory(req.params.id);
  return success(res, "Inventory history fetched successfully.", response, 200);
  
}

const getOptionNames = async (req, res) =>
  success(res, "Options fetched successfully.", await productService.getOptionNames(), 200);
const quickUpdate = async (req, res) =>
  success(res, "Changes saved.", await productService.quickUpdate(req.params.id, req.body), 200);
const bulkUpdate = async (req, res) =>
  success(res, "Changes saved.", await productService.bulkUpdate(req.body), 200);

const planImport = async (req, res) =>
  success(res, "Sheet checked.", await importService.planImport(req.body), 200);
const runImport = async (req, res) =>
  success(res, "Products imported.", await importService.runImport(req.body), 200);
const addPhotos = async (req, res, next) => {
  try {
    return success(res, "Photos added.", await productService.addPhotos(req.files), 200);
  } catch (error) {
    await Promise.all((req.files ?? []).map((file) => fs.unlink(file.path).catch(() => {})));
    return next(error);
  }
};

module.exports = {
  planImport,
  runImport,
  addPhotos,
  getOptionNames,
  quickUpdate,
  bulkUpdate,
  createProduct,
  getProducts,
  getProductById,
  deleteProduct,
  updateProduct,
  inventoryHistory,
  restoreProduct
};