const prisma = require("../config/prisma.js");
const { formatCategoryResponse } = require("../helpers/categoryHelper.js");
const AppError = require("../utils/appError");

const { buildMediaUrl } = require("../helpers/urlHelper.js");
const pictures = require("./pictureService.js");
const { slugify } = require("../helpers/slug");
const { rememberOld } = require("../helpers/oldAddresses");
const { pageNumber, pageSizeNumber } = require("../helpers/queryNumbers");

// A row as the admin pages get it: the picture as an address.
const withUrl = (category) => ({ ...category, image: buildMediaUrl(category.image) });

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
      image: true,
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

const createCategory = async (data, file) => {
  const name = String(data.name ?? "").trim();
  const slug = slugify(name);
  if (!slug) {
    throw new AppError("Category name must contain letters or numbers.", 400);
  }
  const picture = await pictures.preparePicture("categories", file);
  let category;
  try {
    category = await prisma.category.create({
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
  if (picture) category.image = await pictures.setPicture("categories", category.id, picture);
  return withUrl(category);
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
      image: true,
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

// Only these fields and the picture can be changed; the slug follows the name.
const updateCategory = async (id, data, file) => {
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
  const picture = await pictures.preparePicture("categories", file);
  const saved = await prisma.category.update({
    where: { id: parseInt(id) },
    data: update,
  });
  if (saved.slug !== category.slug) await rememberOld("category", category.slug, saved.id);
  if (picture || (data.removeImage && saved.image)) saved.image = await pictures.setPicture("categories", saved.id, picture);
  return withUrl(saved);
};

// Soft delete: the category and its products are hidden from the store
// until it is restored. Products keep their category.
const deleteCategory = async (id, data) => {
  const category = await validateCategoryById(id);
  if (!category) {
    throw new AppError("Category not found.", 404);
  }
  return withUrl(await prisma.category.update({
    where: { id: parseInt(id) },
    data: {
      deletedAt: new Date(),
    },
  }));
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
  const category = await prisma.category.findUnique({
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
  return category && withUrl(category);
};
const restoreCategory = async (id) => {
  const category = await prisma.category.findUnique({
    where: { id: Number(id) },
  });
  if (!category) {
    throw new AppError("Category not found.", 404);
  }
  return withUrl(await prisma.category.update({
    where: { id: Number(id) },
    data: { deletedAt: null },
  }));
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