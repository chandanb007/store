const categoryService = require("../services/categoryService");
const { success } = require("../helpers/apiResponse");
const AppError = require("../utils/appError");
const isAdmin = true;

const getCategories = async (req, res) => {
  const categories = await categoryService.getCategories(req.query,isAdmin);
  return success(res, "Category list", categories, 200);
};

const createCategory = async (req, res, next) => {
  try {
    const body = req.body; // the service builds the slug from the name
    const category = await categoryService.createCategory(body, req.file);
    return success(res, "Category created", category, 201);
  } catch (error) {
    next(error);
  }
};

const getCategory = async (req, res) => {
  const categories = await categoryService.getCategory(req.params.id);
  return success(res, "Category fetched successfully.", categories, 200);
};
const updateCategory = async (req, res) => {
  const category = await categoryService.updateCategory(
    req.params.id,
    req.body,
    req.file,
  );
  return success(res, "Category updated", category, 200);
};

const deleteCategory = async (req, res) => {
  const response = await categoryService.deleteCategory(req.params.id);
  if (!response) {
    throw new AppError("Category not found.", 404);
  }
  return success(res, "Category deleted successfully.", response, 200);
};
const getProductByCategory = async (req, res) => {
  const response = await categoryService.getProductByCategory(req.params.id);
  if (!response) {
    throw new AppError("Category not found.", 404);
  }
  return success(res, "Category products fetched.", response, 200);
};
const updateCategoryStatus = async (req, res) => {
  const isEnabled = req.body?.isEnabled;
  if (typeof isEnabled !== "boolean") throw new AppError("isEnabled must be true or false.", 400);
  const response = await categoryService.updateCategory(req.params.id, { isEnabled });
  return success(res, "Category updated successfully.", response);
};
const restoreCategory = async (req, res) => {
  const response = await categoryService.restoreCategory(req.params.id);
  return success(res, "Category restored successfully.", response);
};

module.exports = {
  getCategories,
  createCategory,
  getCategory,
  updateCategory,
  deleteCategory,
  getProductByCategory,
  updateCategoryStatus,
  restoreCategory,
};