const prisma = require("../config/prisma.js");
const { formatCategoryResponse } = require("../helpers/categoryHelper.js");
const AppError = require("../utils/appError");

const { slugify } = require("../helpers/slug");
const { pageNumber, pageSizeNumber } = require("../helpers/queryNumbers");

const getCategories = async (data,isAdmin) => {
  const page = pageNumber(data?.page);
  // The store menu needs every category, so its default page is large.
  const pageSize = pageSizeNumber(data?.pageSize, isAdmin ? 5 : 100);
  const where = {};
  if (!isAdmin) {
    // The store sees only enabled, not-deleted categories.
    where.isEnabled = true;
    where.deletedAt = null;
  }
  // Count only products that still exist (the store: only visible ones).
  const productCountWhere = isAdmin
    ? { deletedAt: null }
    : { deletedAt: null, isEnabled: true };
  if (data?.search?.trim()) {
    const search = data.search.trim();
    where.OR = [
      {
        name: {
          contains: search,
        },
      },
      {
        description: {
          contains: search,
        },
      },
    ];  
  }
  if (isAdmin && data?.status) {
    where.isEnabled = data.status === 'active' ? true : false;
  }
   const total = await prisma.category.count({
    where,
  });
  const categories = await prisma.category.findMany({
    where : where,
    select: {
      id: true,
      name: true,
      description: true,
      slug: true,
      ...(isAdmin && {
        isEnabled: true,
        deletedAt: true,
      }),
      _count: {
        select: {
          products: { where: productCountWhere },
        },
      },
    },
    skip: (page - 1) * pageSize,
    take: pageSize,
    orderBy: { id: "desc" },
  });
  const totalPages = Math.ceil(total / pageSize);
  const pagination = {
    page,
    pageSize,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
return {
  categories: formatCategoryResponse(categories),
  pagination,
};
};

const createCategory = async (data) => {
  const name = String(data.name ?? "").trim();
  const slug = slugify(name);
  if (!slug) {
    throw new AppError("Category name must contain letters or numbers.", 400);
  }
  try {
    return await prisma.category.create({
      data: {
        name,
        slug,
        description: data.description?.trim() || null,
        ...(data.isEnabled !== undefined && { isEnabled: data.isEnabled === true || data.isEnabled === "true" }),
      },
    });
  } catch (error) {
    if (error.code === "P2002") {
      throw new AppError("Category name or slug already exists.", 400);
    }
    throw error;
  }
};
const getCategory = async (id) => {
  const category = await validateCategoryById(id);
  if (!category) {
    throw new AppError("Category not found.", 404);
  }
  const categoryObj = await prisma.category.findFirstOrThrow({
    where: {
      id: parseInt(id),
    },
    select: {
      id: true,
      name: true,
      description: true,
      slug: true,
      isEnabled: true,
      deletedAt: true,
      _count: {
        select: {
          products: { where: { deletedAt: null } },
        },
      },
    },
  });
  return formatCategoryResponse(categoryObj);
};

// Only these fields can be changed; the slug follows the name.
const updateCategory = async (id, data) => {
  const category = await validateCategoryById(id);
  if (!category) {
    throw new AppError("Category not found.", 404);
  }
  const update = {};
  if (data.name !== undefined) {
    update.name = String(data.name).trim();
    update.slug = slugify(update.name);
    if (!update.slug) {
      throw new AppError("Category name must contain letters or numbers.", 400);
    }
  }
  if (data.description !== undefined) {
    update.description = data.description?.trim() || null;
  }
  if (data.isEnabled !== undefined) {
    if (typeof data.isEnabled !== "boolean") {
      throw new AppError("isEnabled must be true or false.", 400);
    }
    update.isEnabled = data.isEnabled;
  }
  return prisma.category.update({
    where: { id: parseInt(id) },
    data: update,
  });
};

// Soft delete: the category and its products are hidden from the store
// until it is restored. Products keep their category.
const deleteCategory = async (id, data) => {
  const category = await validateCategoryById(id);
  if (!category) {
    throw new AppError("Category not found.", 404);
  }
  return prisma.category.update({
    where: { id: parseInt(id) },
    data: {
      deletedAt: new Date(),
    },
  });
};

const validateCategoryById = async (id) => {
  const category = await prisma.category.findUnique({
    where: {
      id: Number(id),
    },
  });
  return category;
};
const getProductByCategory = async (id) => {
  return await prisma.category.findUnique({
    where: { id: Number(id) },
    include: {
      products: {
        select: {
          id: true,
          title: true,
        },
      },
    },
  });
};
const restoreCategory = async (id) => {
  const category = await prisma.category.findUnique({
    where: { id: Number(id) },
  });
  if (!category) {
    throw new AppError("Category not found.", 404);
  }
  return prisma.category.update({
    where: { id: Number(id) },
    data: { deletedAt: null },
  });
};
module.exports = {
  getCategories,
  createCategory,
  getCategory,
  updateCategory,
  deleteCategory,
  getProductByCategory,
  restoreCategory,
};