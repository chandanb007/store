const prisma = require("../config/prisma.js");
const mediaService = require("../services/mediaService")
const productMediaService = require("../services/productMediaService");
const { buildMediaUrl } = require("../helpers/urlHelper.js");
const { hasInventoryHistory } = require("../helpers/inventoryHelper.js");
const { hasOrderHistory } = require("../helpers/orderHelper.js");
const AppError = require("../utils/appError.js");
const { slugify } = require("../helpers/slug.js");
const { pageNumber, pageSizeNumber, filterNumber } = require("../helpers/queryNumbers.js");
const { productSchema } = require("../validators/productValidator.js");
const { getRatings } = require("./reviewService.js");
const {
  productStockSummary,
  productPriceSummary,
} = require("../helpers/productVariantHelper.js");

// `only` narrows the list further, e.g. to one product.
const getProducts = async (data,isAdmin,only = {}) => {
  const page = pageNumber(data?.page);
  const pageSize = pageSizeNumber(data?.pageSize, 5);
  // Admins see every product, including those in a deleted or disabled
  // category, so they can still edit or move them. The store only shows
  // products whose category is enabled and not deleted.
  const where = isAdmin
    ? {}
    : { category: { deletedAt: null, isEnabled: true } };

  if (isAdmin) {
    // Status filter (admins also see disabled and deleted products)
    if (data?.status === "inactive") {
      where.isEnabled = false;
    } else if (data?.status === "active") {
      where.isEnabled = true;
    }
  } else {
    // The store shows only enabled, not-deleted products.
    where.isEnabled = true;
    where.deletedAt = null;
  }

  Object.assign(where, only);

  // Search
  if (data?.search?.trim()) {
    const search = data.search.trim();

    where.OR = [
      {
        title: {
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

  // Category
  const categoryId = filterNumber(data?.category);
  if (categoryId !== null) {
    where.categoryId = categoryId;
  }

  // Variant price filter
  // Deleted variants are kept only for order history: never list them.
  // Shoppers only see options that are switched on.
  const whereVariant = { deletedAt: null, ...(isAdmin ? {} : { isEnabled: true }) };

  const minPrice = filterNumber(data?.minPrice);
  const maxPrice = filterNumber(data?.maxPrice);
  if (minPrice !== null || maxPrice !== null) {
    whereVariant.price = {
      ...(minPrice !== null && { gte: minPrice }),
      ...(maxPrice !== null && { lte: maxPrice }),
    };
  }

  /*
   * Important:
   * Filter PRODUCTS by their variants as well.
   *
   * Without this, filtering variants inside `include`
   * does not remove products that have no matching variants.
   */
  if (whereVariant.price) {
    where.variants = {
      some: whereVariant,
    };
  }

  // Sorting
  let orderBy = {
    id: "desc",
  };

  if (data?.sort === "name_asc") {
    orderBy = {
      title: "asc",
    };
  } else if (data?.sort === "name_desc") {
    orderBy = {
      title: "desc",
    };
  } else if (data?.sort === "newest") {
    orderBy = {
      id: "desc",
    };
  } else if (data?.sort === "oldest") {
    orderBy = {
      id: "asc",
    };
  }

  /*
   * Get total count WITHOUT pagination.
   */
  const total = await prisma.product.count({
    where,
  });

  /*
   * Get paginated products.
   */
  const products = await prisma.product.findMany({
    where,
    select: {
      id: true,
      title: true,
      slug: true,
      description : true,
      categoryId: true,
      ...(isAdmin && {
          isEnabled: true,
          deletedAt: true,          
        }
      ),
      category: {
        select: {
          name: true,
        },
      },
      productMedia: {
        where: {
          owner: "PRODUCT",
        },
        select: {
          id: true,
          productId :true,
          variantId :true,
          mediaId :true,
          isPrimary :true,
          sortOrder :true,
          owner: true,
          ...(isAdmin && {
            createdAt :true,
            updatedAt :true,
          }),
          media: {
            select: {
              id: true,
              type: true,
              storageKey: true,
              url: true,
              mimeType: true,
              altText: true,              
              ...(isAdmin && {
                fileName : true,
                fileSize : true,
                createdAt :true,
                updatedAt :true,
              })
            }
          },
        },
      },
      variants: {
        where: whereVariant,
        select: {
          id: true,
          productId : true,
          sku : true,
          price : true,
          discountedPrice : true,
          material  : true,
          style: true,
           qty: true,
          ...(isAdmin && {
            isEnabled: true,
            createdAt: true,
            updatedAt : true,
          }),
          productMedia: {
            select: {
              id: true,
              productId :true,
              variantId :true,
              mediaId :true,
              isPrimary :true,
              sortOrder :true,
              owner: true,
              ...(isAdmin && {
                createdAt :true,
                updatedAt :true,
              }),
              media: {
                select: {
                  id: true,
                  type: true,
                  storageKey: true,
                  url: true,
                  mimeType: true,
                  altText: true,              
                  ...(isAdmin && {
                    fileName : true,
                    fileSize : true,
                    createdAt :true,
                    updatedAt :true,
                  })
                }
              },
            },
          },
          variantValues: {
            include: {
              value: {
                select: {
                  value :true,
                  variantType: true,
                },
              },
            },
          },
        },
        },        
    },

    skip: (page - 1) * pageSize,
    take: pageSize,
    orderBy,
  });

  /*
   * Calculate summaries.
   *
   * You can optimize these later to use only the
   * products returned by the current page.
   */
  const stockSummary = await productStockSummary(prisma);
  const priceSummary = await productPriceSummary(prisma);
  const ratings = await getRatings(products.map((product) => product.id));

  const stockMap = Object.fromEntries(
    stockSummary.map((item) => [
      item.productId,
      item._sum.qty ?? 0,
    ])
  );

  const priceMap = Object.fromEntries(
    priceSummary.map((item) => [
      item.productId,
      {
        minPrice:
          item._min.price != null
            ? Number(item._min.price).toFixed(2)
            : null,

        maxPrice:
          item._max.price != null
            ? Number(item._max.price).toFixed(2)
            : null,

        minDiscountPrice:
          item._min.discountedPrice != null
            ? Number(item._min.discountedPrice).toFixed(2)
            : null,

        maxDiscountPrice:
          item._max.discountedPrice != null
            ? Number(item._max.discountedPrice).toFixed(2)
            : null,
      },
    ])
  );

  const formattedProducts = products.map((product) => {
    const primaryMedia = product.productMedia.find(
      (media) => media.isPrimary === true
    );

    return {
      ...product,
       productMedia: product.productMedia.map(pm => ({
        ...pm,
        media: {
            ...pm.media,
            url: buildMediaUrl(pm.media?.url)
        }
    })),

      image: primaryMedia
        ? buildMediaUrl(primaryMedia.media.url)
        : null,

      ...priceMap[product.id],
      rating: ratings[product.id]?.rating ?? null,
      reviewCount: ratings[product.id]?.reviewCount ?? 0,

      totalStock: stockMap[product.id] || 0,
      variants: product.variants.map(variant => ({
        ...variant,

        productMedia: variant.productMedia.map(pm => ({
            ...pm,
            media: {
                ...pm.media,
                url: buildMediaUrl(pm.media?.url)
            }
        }))
    }))
    };
  });

  const totalPages = Math.ceil(total / pageSize);
  return {
    products : formattedProducts,
    pagination: {
      page,
      pageSize,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
};

// What the shopper pays for a product's cheapest option.
const lowestPrice = (variants) =>
  variants.length ? Math.min(...variants.map((v) => v.discountedPrice ?? v.price)) : null;

const SHOP_SORTS = {
  newest: (a, b) => b.id - a.id,
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.reviewCount - a.reviewCount || b.id - a.id,
  "price-low": (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity) || b.id - a.id,
  "price-high": (a, b) => (b.price ?? -1) - (a.price ?? -1) || b.id - a.id,
};

/*
 * The shop page: search, category, price and sorting, by the price shoppers
 * actually pay. The database can't sort by that, so small rows for every match
 * are sorted here, then only the page being shown is loaded in full.
 */
const getShopProducts = async (query = {}) => {
  const page = pageNumber(query.page);
  const pageSize = pageSizeNumber(query.pageSize, 12);
  const search = String(query.search ?? "").trim();
  const limit = (value) => (value === undefined || value === "" || Number.isNaN(Number(value)) ? null : Number(value));
  const [min, max] = [query.minPrice, query.maxPrice].map(limit);
  // An id, or a name as older links have it.
  const wanted = String(query.category ?? "").trim().toLowerCase();

  const rows = await prisma.product.findMany({
    where: {
      isEnabled: true,
      deletedAt: null,
      category: { isEnabled: true, deletedAt: null },
      ...(search && { OR: [{ title: { contains: search } }, { description: { contains: search } }] }),
    },
    select: {
      id: true,
      category: { select: { id: true, name: true } },
      variants: { where: { isEnabled: true, deletedAt: null }, select: { price: true, discountedPrice: true } },
      productMedia: { where: { owner: "PRODUCT" }, orderBy: { isPrimary: "desc" }, take: 1, select: { isPrimary: true, media: { select: { url: true } } } },
    },
    orderBy: { id: "desc" },
  });
  const ratings = await getRatings(rows.map((row) => row.id));
  const inPrice = rows
    .map((row) => ({ ...row, price: lowestPrice(row.variants), rating: null, reviewCount: 0, ...ratings[row.id] }))
    .filter((row) => (min === null || (row.price !== null && row.price >= min)) && (max === null || (row.price !== null && row.price <= max)));

  // Categories that have something to show, with a product's picture.
  const categories = new Map();
  for (const { category, productMedia } of inPrice) {
    const entry = categories.get(category.id) ?? { ...category, count: 0, image: null };
    entry.count += 1;
    entry.image ??= buildMediaUrl(productMedia[0]?.media.url);
    categories.set(category.id, entry);
  }

  const matches = inPrice
    .filter((row) => !wanted || String(row.category.id) === wanted || row.category.name.toLowerCase() === wanted)
    .sort(Object.hasOwn(SHOP_SORTS, query.sort ?? "") ? SHOP_SORTS[query.sort] : SHOP_SORTS.newest);
  const ids = matches.slice((page - 1) * pageSize, page * pageSize).map((row) => row.id);
  const { products } = ids.length ? await getProducts({ pageSize: 100 }, false, { id: { in: ids } }) : { products: [] };
  const totalPages = Math.ceil(matches.length / pageSize);
  return {
    products: products.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)),
    categories: [...categories.values()].sort((a, b) => a.name.localeCompare(b.name)),
    pagination: { page, pageSize, total: matches.length, totalPages, hasNextPage: page < totalPages, hasPreviousPage: page > 1 },
  };
};

// One product as shoppers see it, by slug or id.
const getPublicProduct = async (key) => {
  const lookups = [{ slug: key }];
  if (/^[1-9]\d{0,8}$/.test(key)) lookups.push({ id: Number(key) });
  for (const only of lookups) {
    const { products } = await getProducts({}, false, only);
    if (products.length) return products[0];
  }
  throw new AppError("Product not found.", 404);
};

// Checks the form's own fields and returns only those: anything else sent with
// the form is ignored.
const toProductData = (body) => {
  const { value, error } = productSchema.validate(body ?? {});
  if (error) {
    throw new AppError(error.details[0].message.replace(/"/g, ""), 400);
  }
  const slug = slugify(value.title);
  if (!slug) {
    throw new AppError("Title must contain letters or numbers.", 400);
  }
  return { ...value, slug };
};

const requireCategory = async (tx, categoryId) => {
  const category = await tx.category.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!category) {
    throw new AppError("That category no longer exists. Choose another.", 400);
  }
};

// The variants arrive as a JSON list.
const parseVariants = (value) => {
  let variants;
  try {
    variants = typeof value === "string" ? JSON.parse(value) : value ?? [];
  } catch {
    variants = null;
  }
  if (!Array.isArray(variants) || variants.some((variant) => !variant || typeof variant !== "object")) {
    throw new AppError("The product's variants couldn't be read. Please try again.", 400);
  }
  return variants;
};

const createProduct = async (data, files) => {
  const productData = toProductData(data);
  const parsedVariants = parseVariants(data.variants);
  if (parsedVariants.length === 0) {
    throw new AppError("Add at least one variant.", 400);
  }
  // Check every variant before creating anything.
  const variantData = parsedVariants.map(toVariantData);

  return prisma.$transaction(
    async (tx) => {
      await requireCategory(tx, productData.categoryId);
      const product = await tx.product.create({
        data: productData,
      });

      const primaryImages =
        files?.filter(
          (file) => file.fieldname === "primaryImages"
        ) || [];

      const variantImages = {};

      files?.forEach((file) => {
        if (file.fieldname.startsWith("variantImages_")) {
          const index = Number(
            file.fieldname.replace("variantImages_", "")
          );

          if (!variantImages[index]) {
            variantImages[index] = [];
          }

          variantImages[index].push(file);
        }
      });

      for (const [index, file] of primaryImages.entries()) {
        const media = await mediaService.saveMedia(tx, {
          type: file.mimetype.startsWith("image/")
            ? "IMAGE"
            : "VIDEO",
          fileName: file.filename,
          storageKey: file.path.replace(/\\/g, "/"),
          url: file.path.replace(/\\/g, "/"),
          mimeType: file.mimetype,
          fileSize: file.size,
          altText: file.originalname,
        });

        await productMediaService.saveProductMedia(tx, {
          productId: product.id,
          mediaId: media.id,
          owner: "PRODUCT",
          isPrimary: index === 0,
          sortOrder: index,
        });
      }

      // Handle variant details and attribute creation
      for (const [index, variant] of parsedVariants.entries()) {
        const images = variantImages[index] || [];

        await createProductVariant(
          product.id,
          variant,
          images,
          tx,
          variantData[index],
        );
      }

      return tx.product.findUnique({
        where: {
          id: product.id,
        },

        include: {
          variants: {
            include: {
              variantValues: {
                include: {
                  value: {
                    include: {
                      variantType: true,
                    },
                  },
                },
              },
            },
          },
        },
      });
    },
    {
      maxWait: 10000,
      timeout: 40000,
    }
  );
};
const getProductById = async (data) => {
  return prisma.product.findFirstOrThrow({
    where: {
      id: Number(data),
    },
    include: {
      variants: {
        include: {
          variantValues: {
            include: {
              value: {
                include: {
                  variantType: true,
                },
              },
            },
          },
        },
      },
    },
  });
};
// Delete is a soft delete: the product is hidden but kept for order history.
const deleteProduct = async (id, data) => {
  return prisma.product.update({
    where: { id: parseInt(id) },
    data : {deletedAt: new Date(),isEnabled:false}
  });
};
const restoreProduct = async (id, data) => {
  return prisma.product.update({
    where: { id: parseInt(id) },
    data : {deletedAt: null,isEnabled:true}
  });
};
// Helper: parses an id list that may arrive as an array, a JSON string "[1,2,3]",
// or a comma-separated string "1,2,3".
function parseIdList(value) {
  if (!value || value === "null" || value === "undefined") return [];
  try {
    const list = Array.isArray(value) ? value : JSON.parse(value);
    return (Array.isArray(list) ? list : [list]).map(Number).filter(Boolean);
  } catch {
    return String(value)
      .split(",")
      .map((id) => Number(id))
      .filter(Boolean);
  }
}

const MAX_PRICE = 10000000; // ₹1 crore
const MAX_QTY = 1000000;

// Checks one variant from the form and returns the fields to save.
// Prices are whole rupees (the columns are Int). An empty discounted price
// is stored as null: storing 0 would make the item free in the cart.
const toVariantData = (variant) => {
  const sku = String(variant.sku ?? "").trim();
  const price = Number(variant.price);
  const qty = Number(variant.qty);
  const rawDiscount = variant.discountedPrice;
  const hasDiscount =
    rawDiscount !== undefined &&
    rawDiscount !== null &&
    String(rawDiscount).trim() !== "";
  const discountedPrice = hasDiscount ? Number(rawDiscount) : null;

  if (!sku) {
    throw new AppError("Every variant needs a SKU.", 400);
  }
  if (!Number.isInteger(price) || price <= 0) {
    throw new AppError(`Price for ${sku} must be a whole number above 0.`, 400);
  }
  if (price > MAX_PRICE) {
    throw new AppError(`Price for ${sku} can be up to ₹${MAX_PRICE.toLocaleString("en-IN")}.`, 400);
  }
  if (qty > MAX_QTY) {
    throw new AppError(`Quantity for ${sku} can be up to ${MAX_QTY.toLocaleString("en-IN")}.`, 400);
  }
  if (!Number.isInteger(qty) || qty < 0) {
    throw new AppError(`Quantity for ${sku} must be a whole number, 0 or more.`, 400);
  }
  if (
    discountedPrice !== null &&
    (!Number.isInteger(discountedPrice) ||
      discountedPrice <= 0 ||
      discountedPrice > price)
  ) {
    throw new AppError(
      `Discounted price for ${sku} must be a whole number from 1 up to the price.`,
      400,
    );
  }
  if (variant.attributes !== undefined && !Array.isArray(variant.attributes)) {
    throw new AppError(`The attributes of ${sku} couldn't be read. Please try again.`, 400);
  }
  // One value per type: shoppers couldn't choose between two colours.
  const types = new Set();
  for (const attribute of variant.attributes ?? []) {
    const type = readAttribute(attribute)?.type.toLowerCase();
    if (!type) continue;
    if (types.has(type)) {
      throw new AppError(`${sku} has "${type}" twice. Add another variant for the second value.`, 400);
    }
    types.add(type);
  }
  return {
    sku,
    price,
    discountedPrice,
    qty,
    material: String(variant.material ?? "").trim() || null,
    style: String(variant.style ?? "").trim() || null,
  };
};

// Unlinks ProductMedia rows and deletes the Media rows nothing else uses.
// Returns the files to remove from disk; the caller removes them only after
// the transaction commits, so a failed save never loses images.
const removeProductMedia = async (tx, productMediaRecords) => {
  if (productMediaRecords.length === 0) return [];
  const mediaIds = [...new Set(productMediaRecords.map((pm) => pm.mediaId))];

  await tx.productMedia.deleteMany({
    where: { id: { in: productMediaRecords.map((pm) => pm.id) } },
  });

  const stillUsed = await tx.productMedia.groupBy({
    by: ["mediaId"],
    where: { mediaId: { in: mediaIds } },
    _count: { mediaId: true },
  });
  const stillUsedIds = new Set(stillUsed.map((u) => u.mediaId));
  const orphanIds = mediaIds.filter((id) => !stillUsedIds.has(id));
  if (orphanIds.length === 0) return [];

  const orphans = await tx.media.findMany({
    where: { id: { in: orphanIds } },
    select: { storageKey: true },
  });
  await tx.media.deleteMany({ where: { id: { in: orphanIds } } });
  return orphans.map((m) => m.storageKey);
};

// Attribute values (e.g. Color: Red) are shared between products. Delete a
// value only when no variant uses it any more, and its type only when it has
// no values left.
const removeUnusedVariantValues = async (tx, valueIds) => {
  for (const valueId of new Set(valueIds)) {
    const inUse = await tx.productVariantValue.count({ where: { valueId } });
    if (inUse > 0) continue;
    const value = await tx.variantValue.delete({ where: { id: valueId } });
    const typeInUse = await tx.variantValue.count({
      where: { variantTypeId: value.variantTypeId },
    });
    if (typeInUse === 0) {
      await tx.variantType.delete({ where: { id: value.variantTypeId } });
    }
  }
};

// Keeps exactly one primary product image: the one the admin picked if it
// still exists, else the current primary, else the first image.
const ensurePrimaryImage = async (tx, productId, requestedId) => {
  const media = await tx.productMedia.findMany({
    where: { productId, owner: "PRODUCT" },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  if (media.length === 0) return;

  const requested = Number(requestedId);
  const primary =
    media.find((m) => m.id === requested) ??
    media.find((m) => m.isPrimary) ??
    media[0];

  await tx.productMedia.updateMany({
    where: { productId, owner: "PRODUCT", isPrimary: true, id: { not: primary.id } },
    data: { isPrimary: false },
  });
  if (!primary.isPrimary) {
    await tx.productMedia.update({
      where: { id: primary.id },
      data: { isPrimary: true },
    });
  }
};

const updateProduct = async (id, body, files) => {
  const productId = Number(id);
  const productData = toProductData(body);
  const variants = parseVariants(body.variants);
  // Check every variant before changing anything.
  const variantData = variants.map(toVariantData);

  const filesToDelete = [];

  const product = await prisma.$transaction(
    async (tx) => {
      const existing = await tx.product.findUnique({
        where: { id: productId },
        include: { variants: { select: { id: true } } },
      });
      if (!existing) {
        throw new AppError("Product not found.", 404);
      }
      await requireCategory(tx, productData.categoryId);
      // Keep the product's web address unless its name really changed.
      if (existing.title === productData.title) {
        delete productData.slug;
      }

      // 1. Update product
      const product = await tx.product.update({
        where: { id: productId },
        data: productData,
      });

      // 2. Delete selected images (product or variant images of this product)
      const deletedProductMediaIds = parseIdList(body.deletedProductMediaIds);
      if (deletedProductMediaIds.length > 0) {
        const records = await tx.productMedia.findMany({
          where: { id: { in: deletedProductMediaIds }, productId },
        });
        filesToDelete.push(...(await removeProductMedia(tx, records)));
      }

      // 3. Delete selected attributes, only from this product's variants
      const deletedAttributeIds = parseIdList(body.deletedVariantAttributes);
      if (deletedAttributeIds.length > 0) {
        const attributes = await tx.productVariantValue.findMany({
          where: { id: { in: deletedAttributeIds }, variant: { productId } },
        });
        await tx.productVariantValue.deleteMany({
          where: { id: { in: attributes.map((a) => a.id) } },
        });
        await removeUnusedVariantValues(
          tx,
          attributes.map((a) => a.valueId),
        );
      }

      // 4. Upload new product images
      const primaryImages =
        files?.filter((file) => file.fieldname === "primaryImages") || [];
      if (primaryImages.length > 0) {
        const maxSortOrder = await tx.productMedia.aggregate({
          where: { productId, owner: "PRODUCT" },
          _max: { sortOrder: true },
        });
        let sortOrder = (maxSortOrder._max.sortOrder ?? -1) + 1;
        for (const file of primaryImages) {
          const media = await mediaService.saveMedia(tx, mediaDataFromFile(file));
          await productMediaService.saveProductMedia(tx, {
            productId,
            mediaId: media.id,
            owner: "PRODUCT",
            isPrimary: false,
            sortOrder: sortOrder++,
          });
        }
      }

      // 5. Delete selected variants
      const deletedVariantIds = parseIdList(body.deletedVariantIds);
      if (deletedVariantIds.length > 0) {
        const deletingVariants = await tx.productVariant.findMany({
          where: { id: { in: deletedVariantIds }, productId },
          include: { productMedia: true },
        });

        for (const variant of deletingVariants) {
          // A deleted variant must not stay in anyone's cart or wishlist.
          await tx.cartItem.deleteMany({ where: { variantId: variant.id } });
          await tx.wishListItem.deleteMany({
            where: { productVariantId: variant.id },
          });

          const hasHistory =
            (await hasInventoryHistory(tx, variant.id)) ||
            (await hasOrderHistory(tx, productId, variant.id));

          // Sold before: keep the row for order history, hide it instead.
          if (hasHistory) {
            await tx.productVariant.update({
              where: { id: variant.id },
              data: { isEnabled: false, deletedAt: new Date() },
            });
            continue;
          }

          filesToDelete.push(...(await removeProductMedia(tx, variant.productMedia)));
          const values = await tx.productVariantValue.findMany({
            where: { variantId: variant.id },
          });
          await tx.productVariantValue.deleteMany({
            where: { variantId: variant.id },
          });
          await removeUnusedVariantValues(
            tx,
            values.map((v) => v.valueId),
          );
          await tx.productVariant.delete({ where: { id: variant.id } });
        }
      }

      // 6. Update existing variants and add new ones. Variant images arrive
      // as variantImages_<index>, where index is the variant's position.
      const variantImages = {};
      files?.forEach((file) => {
        if (file.fieldname.startsWith("variantImages_")) {
          const index = Number(file.fieldname.replace("variantImages_", ""));
          (variantImages[index] ??= []).push(file);
        }
      });
      const ownVariantIds = new Set(existing.variants.map((v) => v.id));

      for (const [index, variant] of variants.entries()) {
        const images = variantImages[index] ?? [];
        if (variant.id === undefined || variant.id === null) {
          await createProductVariant(productId, variant, images, tx, variantData[index]);
          continue;
        }
        const variantId = Number(variant.id);
        if (!ownVariantIds.has(variantId)) {
          throw new AppError(`Variant ${variantId} does not belong to this product.`, 400);
        }
        await tx.productVariant.update({
          where: { id: variantId },
          data: variantData[index],
        });
        if (images.length > 0) {
          await uploadVariantImages(images, productId, variantId, tx);
        }
        for (const attribute of variant.attributes ?? []) {
          if (attribute.id) {
            await updateAttribute(tx, attribute.id, variantId, attribute);
          } else {
            await createAttribute(attribute, variantId, tx);
          }
        }
      }

      // 7. Exactly one primary image, preferring the admin's choice
      await ensurePrimaryImage(tx, productId, body.primaryMediaId);

      return product;
    },
    {
      maxWait: 60000,
      timeout: 60000,
    },
  );

  // Remove image files only now that the changes are saved.
  for (const filePath of filesToDelete) {
    await mediaService.deleteMediaFile(filePath);
  }
  return product;
};
const inventoryHistory = async (id) => {
  return prisma.inventoryTransaction.findMany({
  where: {
    productId: Number(id)
  },
  orderBy: {
    createdAt: "desc"
  }
});
};
const mediaDataFromFile = (file) => ({
  type: file.mimetype.startsWith("image/") ? "IMAGE" : "VIDEO",
  fileName: file.filename,
  storageKey: file.path.replace(/\\/g, "/"),
  url: file.path.replace(/\\/g, "/"),
  mimeType: file.mimetype,
  fileSize: file.size,
  altText: file.originalname,
});
const createProductVariant = async (productId, variant, images = [], tx, data = toVariantData(variant)) => {
  const newVariant = await tx.productVariant.create({
    data: { productId, ...data },
  });
  if (images.length > 0) {
    await uploadVariantImages(images, productId, newVariant.id, tx);
  }
  for (const attribute of variant.attributes ?? []) {
    await createAttribute(attribute, newVariant.id, tx);
  }
};
const uploadVariantImages = async (images, productId, variantId, tx) => {
  for (const file of images) {
    const media = await mediaService.saveMedia(tx, mediaDataFromFile(file));
    await productMediaService.saveProductMedia(tx, {
      productId: productId,
      variantId: variantId,
      mediaId: media.id,
      owner: "VARIANT",
      isPrimary: false,
    });
  }
};
// Returns the trimmed type and value of an attribute row, or null when the
// row was left blank.
const readAttribute = (attribute) => {
  const type = String(attribute?.variantType ?? "").trim();
  const value = String(attribute?.variantValue ?? "").trim();
  if (!type && !value) return null;
  if (!type || !value) {
    throw new AppError("Each attribute needs both a type and a value.", 400);
  }
  return { type, value };
};
const findOrCreateVariantValue = async (tx, typeName, valueName) => {
  const variantType =
    (await tx.variantType.findUnique({ where: { name: typeName } })) ??
    (await tx.variantType.create({ data: { name: typeName } }));
  const variantValue =
    (await tx.variantValue.findFirst({
      where: { variantTypeId: variantType.id, value: valueName },
    })) ??
    (await tx.variantValue.create({
      data: { variantTypeId: variantType.id, value: valueName },
    }));
  return variantValue.id;
};
const createAttribute = async (attribute, variantId, tx) => {
  const parsed = readAttribute(attribute);
  if (!parsed) return;
  const valueId = await findOrCreateVariantValue(tx, parsed.type, parsed.value);
  await tx.productVariantValue.create({
    data: { variantId, valueId },
  });
};
// Values are shared between products, so editing never renames the shared
// value: it points this variant at the matching value instead, creating it
// if needed, and drops the old value if nothing else uses it.
const updateAttribute = async (tx, attributeId, variantId, newAttribute) => {
  const current = await tx.productVariantValue.findFirst({
    where: { id: Number(attributeId), variantId },
    include: { value: { include: { variantType: true } } },
  });
  if (!current) {
    throw new AppError(`Attribute ${attributeId} does not belong to this variant.`, 400);
  }
  const parsed = readAttribute(newAttribute);
  if (!parsed) {
    throw new AppError("Each attribute needs both a type and a value.", 400);
  }
  if (
    current.value.variantType.name === parsed.type &&
    current.value.value === parsed.value
  ) {
    return;
  }
  const valueId = await findOrCreateVariantValue(tx, parsed.type, parsed.value);
  await tx.productVariantValue.update({
    where: { id: current.id },
    data: { valueId },
  });
  await removeUnusedVariantValues(tx, [current.valueId]);
};

module.exports = {
  getPublicProduct,
  getShopProducts,
  createProduct,
  getProducts,
  getProductById,
  deleteProduct,
  updateProduct,
  inventoryHistory,
  restoreProduct
};
