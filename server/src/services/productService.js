const prisma = require("../config/prisma.js");
const mediaService = require("../services/mediaService")
const productMediaService = require("../services/productMediaService");
const { buildMediaUrl } = require("../helpers/urlHelper.js");
const { hasInventoryHistory } = require("../helpers/inventoryHelper.js");
const { hasOrderHistory } = require("../helpers/orderHelper.js");
const AppError = require("../utils/appError.js");
const { readRate, readHsn } = require("./businessService.js");
const { slugify } = require("../helpers/slug.js");
const { findOld, rememberOld } = require("../helpers/oldAddresses.js");
const { MAX_INT, pageNumber, pageSizeNumber, filterNumber } = require("../helpers/queryNumbers.js");
const { productSchema } = require("../validators/productValidator.js");
const { getRatings } = require("./reviewService.js");
const {
  productStockSummary,
  productPriceSummary,
} = require("../helpers/productVariantHelper.js");

const LOW_STOCK = 5; // the same level as on the Stats overview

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
    // Deleted products are listed only when asked for.
    where.deletedAt = data?.status === "deleted" ? { not: null } : null;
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
      ...(isAdmin ? [{ variants: { some: { deletedAt: null, sku: { contains: search } } } }] : []),
    ];
  }

  // Category
  const categoryId = filterNumber(data?.category);
  if (categoryId !== null) {
    where.categoryId = categoryId;
  }

  // Deleted variants are kept only for order history: never list them.
  // Shoppers only see options that are switched on.
  const whereVariant = { deletedAt: null, ...(isAdmin ? {} : { isEnabled: true }) };

  // Price and stock pick the products. A product that matches is always listed
  // with all of its options.
  const someVariant = {};
  const minPrice = filterNumber(data?.minPrice);
  const maxPrice = filterNumber(data?.maxPrice);
  if (minPrice !== null || maxPrice !== null) {
    someVariant.price = {
      ...(minPrice !== null && { gte: minPrice }),
      ...(maxPrice !== null && { lte: maxPrice }),
    };
  }
  if (isAdmin && data?.stock === "low") someVariant.qty = { gt: 0, lte: LOW_STOCK };
  if (isAdmin && data?.stock === "out") someVariant.qty = { lte: 0 };
  if (Object.keys(someVariant).length > 0) {
    where.variants = { some: { ...whereVariant, ...someVariant } };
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
          hsnCode: true,
          gstRate: true,
        }
      ),
      category: {
        select: {
          name: true,
          slug: true,
        },
      },
      productMedia: {
        where: {
          owner: "PRODUCT",
        },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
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

  // Of the options being shown: shoppers don't see switched-off ones.
  const summarised = { ...whereVariant, productId: { in: products.map((product) => product.id) } };
  const stockSummary = await productStockSummary(prisma, summarised);
  const priceSummary = await productPriceSummary(prisma, summarised);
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
  // Its web address, or as older links have it: its id, name or earlier address.
  const wanted = String(query.category ?? "").trim().toLowerCase();
  const renamed = findOld("category", wanted);
  const isWanted = ({ id, name, slug }) => [String(id), name.toLowerCase(), slug].includes(wanted);

  const rows = await prisma.product.findMany({
    where: {
      isEnabled: true,
      deletedAt: null,
      category: { isEnabled: true, deletedAt: null },
      ...(search && { OR: [{ title: { contains: search } }, { description: { contains: search } }] }),
    },
    select: {
      id: true,
      category: { select: { id: true, name: true, slug: true, image: true } },
      variants: { where: { isEnabled: true, deletedAt: null }, select: { price: true, discountedPrice: true } },
    },
    orderBy: { id: "desc" },
  });
  const ratings = await getRatings(rows.map((row) => row.id));
  const inPrice = rows
    .map((row) => ({ ...row, price: lowestPrice(row.variants), rating: null, reviewCount: 0, ...ratings[row.id] }))
    .filter((row) => (min === null || (row.price !== null && row.price >= min)) && (max === null || (row.price !== null && row.price <= max)));

  // Categories that have something to show.
  const categories = new Map();
  for (const { category } of inPrice) {
    const entry = categories.get(category.id) ?? { ...category, count: 0, image: buildMediaUrl(category.image) };
    entry.count += 1;
    categories.set(category.id, entry);
  }

  const known = rows.some((row) => isWanted(row.category));
  const matches = inPrice
    .filter((row) => !wanted || (known ? isWanted(row.category) : row.category.id === renamed))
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
  const renamed = findOld("product", key);
  if (renamed) {
    const { products } = await getProducts({}, false, { id: renamed });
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
  if (value.gstRate !== undefined) value.gstRate = readRate(value.gstRate);
  if (value.hsnCode !== undefined) value.hsnCode = readHsn(value.hsnCode);
  return { ...value, slug };
};

const requireCategory = async (tx, categoryId) => {
  const category = await tx.category.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!category) {
    throw new AppError("That category no longer exists. Choose another.", 400);
  }
};

// Titles are unique. A deleted product keeps its title, so say where it is.
const requireFreeTitle = async (tx, title, exceptId = 0) => {
  const taken = await tx.product.findFirst({ where: { title, id: { not: exceptId } }, select: { deletedAt: true } });
  if (!taken) return;
  throw new AppError(
    taken.deletedAt
      ? `A deleted product is called "${title}". Restore it from the Deleted list, or choose another name.`
      : `You already have a product called "${title}". Choose another name.`,
    400,
  );
};

// "Tea-set" and "Tea set" would share a web address: the second gets a number.
const freeSlug = async (tx, slug, exceptId = 0) => {
  for (let n = 1; ; n += 1) {
    const candidate = n === 1 ? slug : `${slug}-${n}`;
    const taken = await tx.product.findFirst({ where: { slug: candidate, id: { not: exceptId } }, select: { id: true } });
    if (!taken) return candidate;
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
  const variantData = toVariantList(parsedVariants);

  return prisma.$transaction(
    async (tx) => {
      await requireCategory(tx, productData.categoryId);
      await requireFreeTitle(tx, productData.title);
      productData.slug = await freeSlug(tx, productData.slug);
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
          product.title,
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
// One product with everything the edit form needs, deleted or not.
const getProductById = async (id) => {
  const { products } = await getProducts({}, true, { id: Number(id), deletedAt: undefined });
  if (!products.length) throw new AppError("Product not found.", 404);
  return products[0];
};

// The option names and values in use, to suggest while typing.
const getOptionNames = async () => {
  const types = await prisma.variantType.findMany({ include: { values: { select: { value: true } } }, orderBy: { id: "asc" } });
  return types.map((type) => ({ name: type.name, values: [...new Set(type.values.map((v) => v.value))] }));
};

// Price, stock and visibility, changed straight from the list.
const quickUpdate = async (id, body) => {
  const productId = Number(id);
  const variants = parseVariants(body?.variants);
  const { isEnabled } = body ?? {};
  if (isEnabled !== undefined && typeof isEnabled !== "boolean") {
    throw new AppError("Status must be active or inactive.", 400);
  }
  await prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id: productId },
      include: { variants: { where: { deletedAt: null } } },
    });
    if (!product) throw new AppError("Product not found.", 404);
    if (product.deletedAt) throw new AppError("Restore this product before changing it.", 400);
    if (isEnabled !== undefined) {
      await tx.product.update({ where: { id: productId }, data: { isEnabled } });
    }
    for (const change of variants) {
      const variant = product.variants.find((v) => v.id === Number(change.id));
      if (!variant) throw new AppError("One of these options no longer exists. Reload the page.", 400);
      const { price, discountedPrice, qty } = toVariantData({ ...change, sku: variant.sku });
      await tx.productVariant.update({ where: { id: variant.id }, data: { price, discountedPrice } });
      await changeStock(tx, variant, qty, change.qtyWas);
    }
  });
  return getProductById(productId);
};

const BULK_ACTIONS = {
  show: { where: { deletedAt: null }, data: { isEnabled: true } },
  hide: { where: { deletedAt: null }, data: { isEnabled: false } },
  delete: { where: { deletedAt: null }, data: { isEnabled: false, deletedAt: () => new Date() } },
};
// Shows, hides or deletes several products at once.
const bulkUpdate = async (body) => {
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids)] : [];
  const action = Object.hasOwn(BULK_ACTIONS, body?.action ?? "") ? BULK_ACTIONS[body.action] : null;
  if (!action) throw new AppError("Choose what to do with the products.", 400);
  if (ids.length === 0 || ids.length > 100 || ids.some((id) => !Number.isInteger(id) || id < 1 || id > MAX_INT)) {
    throw new AppError("Choose between 1 and 100 products.", 400);
  }
  const data = { ...action.data, ...(action.data.deletedAt && { deletedAt: action.data.deletedAt() }) };
  const { count } = await prisma.product.updateMany({ where: { id: { in: ids }, ...action.where }, data });
  return { count };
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
const MAX_VARIANTS = 100;

// Checks one variant from the form and returns the fields to save.
// Prices are whole rupees (the columns are Int). An empty discounted price
// is stored as null: storing 0 would make the item free in the cart.
const toVariantData = (variant, index = 0) => {
  const sku = String(variant.sku ?? "").trim();
  const price = Number(variant.price);
  const qty = Number(variant.qty);
  const rawDiscount = variant.discountedPrice;
  const hasDiscount =
    rawDiscount !== undefined &&
    rawDiscount !== null &&
    String(rawDiscount).trim() !== "";
  const discountedPrice = hasDiscount ? Number(rawDiscount) : null;

  if (variant.attributes !== undefined && !Array.isArray(variant.attributes)) {
    throw new AppError("The product's options couldn't be read. Please try again.", 400);
  }
  // What the admin knows this option by, for messages.
  const name = (variant.attributes ?? []).map((a) => String(a?.variantValue ?? "").trim()).filter(Boolean).join(" / ")
    || sku || (index ? `option ${index + 1}` : "the product");
  if (sku.length > 100) {
    throw new AppError(`The SKU of ${name} can have up to 100 characters.`, 400);
  }
  if (!Number.isInteger(price) || price <= 0) {
    throw new AppError(`Price for ${name} must be a whole number above 0.`, 400);
  }
  if (price > MAX_PRICE) {
    throw new AppError(`Price for ${name} can be up to ₹${MAX_PRICE.toLocaleString("en-IN")}.`, 400);
  }
  if (qty > MAX_QTY) {
    throw new AppError(`Quantity for ${name} can be up to ${MAX_QTY.toLocaleString("en-IN")}.`, 400);
  }
  if (!Number.isInteger(qty) || qty < 0) {
    throw new AppError(`Quantity for ${name} must be a whole number, 0 or more.`, 400);
  }
  if (
    discountedPrice !== null &&
    (!Number.isInteger(discountedPrice) ||
      discountedPrice <= 0 ||
      discountedPrice > price)
  ) {
    throw new AppError(
      `Discounted price for ${name} must be a whole number from 1 up to the price.`,
      400,
    );
  }
  // One value per type: shoppers couldn't choose between two colours.
  const types = new Set();
  for (const attribute of variant.attributes ?? []) {
    const type = readAttribute(attribute)?.type.toLowerCase();
    if (!type) continue;
    if (types.has(type)) {
      throw new AppError(`${name} has "${type}" twice.`, 400);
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

// Checks the whole list: each option, then that no SKU or combination repeats.
const toVariantList = (variants) => {
  if (variants.length > MAX_VARIANTS) {
    throw new AppError(`A product can have up to ${MAX_VARIANTS} options.`, 400);
  }
  const list = variants.map(toVariantData);
  const skus = new Set();
  const combinations = new Set();
  for (const [index, { sku }] of list.entries()) {
    if (sku && skus.has(sku.toLowerCase())) throw new AppError(`SKU ${sku} is used twice.`, 400);
    if (sku) skus.add(sku.toLowerCase());
    const values = (variants[index].attributes ?? []).map(readAttribute).filter(Boolean);
    const combination = JSON.stringify(values.map((v) => `${v.type}:${v.value}`.toLowerCase()).sort());
    if (combinations.has(combination)) {
      throw new AppError(
        values.length ? `${values.map((v) => v.value).join(" / ")} is listed twice.` : "Give each option its own size, colour or other value.",
        400,
      );
    }
    combinations.add(combination);
  }
  return list;
};

// Makes sure a typed SKU is free. One left behind by a removed option is
// released: past orders keep their own copy of the SKU.
const claimSku = async (tx, sku, ownId = 0) => {
  const holder = await tx.productVariant.findUnique({
    where: { sku },
    select: { id: true, deletedAt: true, product: { select: { title: true } } },
  });
  if (!holder || holder.id === ownId) return;
  if (!holder.deletedAt) {
    throw new AppError(`SKU ${sku} is already used by "${holder.product.title}".`, 400);
  }
  await tx.productVariant.update({ where: { id: holder.id }, data: { sku: `${sku}~removed-${holder.id}` } });
};

// "Cotton Shirt", Red, M -> COTTON-SHIRT-RED-M
const makeSku = async (tx, title, attributes) => {
  const part = (text, length) => slugify(text).normalize("NFD").replace(/[^a-z0-9-]/g, "").slice(0, length).replace(/^-+|-+$/g, "").toUpperCase();
  const values = (attributes ?? []).map((a) => part(String(a?.variantValue ?? ""), 10));
  const base = [part(title, 16) || "ITEM", ...values].filter(Boolean).join("-");
  for (let n = 1; ; n += 1) {
    const sku = n === 1 ? base : `${base}-${n}`;
    if (!(await tx.productVariant.findUnique({ where: { sku }, select: { id: true } }))) return sku;
  }
};

// Sets the stock to what the admin typed. `qtyWas` is the number the form was
// showing: anything sold since then is still taken off.
const changeStock = async (tx, variant, qty, qtyWas) => {
  const shown = Number.isInteger(qtyWas) ? qtyWas : variant.qty;
  if (qty === shown) return;
  const change = Math.max(variant.qty + qty - shown, 0) - variant.qty;
  if (change === 0) return;
  await tx.productVariant.update({ where: { id: variant.id }, data: { qty: { increment: change } } });
  await tx.inventoryTransaction.create({
    data: { productId: variant.productId, variantId: variant.id, qty: change, type: "ADJUSTMENT", notes: "Stock changed by an admin" },
  });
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
  const variantData = toVariantList(variants);

  const filesToDelete = [];
  let oldSlug;

  const product = await prisma.$transaction(
    async (tx) => {
      const existing = await tx.product.findUnique({
        where: { id: productId },
        include: { variants: { select: { id: true, productId: true, qty: true } } },
      });
      if (!existing) {
        throw new AppError("Product not found.", 404);
      }
      await requireCategory(tx, productData.categoryId);
      // Keep the product's web address unless its name really changed.
      if (existing.title === productData.title) {
        delete productData.slug;
      } else {
        await requireFreeTitle(tx, productData.title, productId);
        productData.slug = await freeSlug(tx, productData.slug, productId);
        oldSlug = existing.slug;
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

      // 3. Upload new product images
      const primaryImages =
        files?.filter((file) => file.fieldname === "primaryImages") || [];
      const newImageIds = [];
      if (primaryImages.length > 0) {
        const maxSortOrder = await tx.productMedia.aggregate({
          where: { productId, owner: "PRODUCT" },
          _max: { sortOrder: true },
        });
        let sortOrder = (maxSortOrder._max.sortOrder ?? -1) + 1;
        for (const file of primaryImages) {
          const media = await mediaService.saveMedia(tx, mediaDataFromFile(file));
          const saved = await productMediaService.saveProductMedia(tx, {
            productId,
            mediaId: media.id,
            owner: "PRODUCT",
            isPrimary: false,
            sortOrder: sortOrder++,
          });
          newImageIds.push(saved.id);
        }
      }

      // 4. Delete selected variants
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

      // 5. Update existing variants and add new ones. Variant images arrive
      // as variantImages_<index>, where index is the variant's position.
      const variantImages = {};
      files?.forEach((file) => {
        if (file.fieldname.startsWith("variantImages_")) {
          const index = Number(file.fieldname.replace("variantImages_", ""));
          (variantImages[index] ??= []).push(file);
        }
      });
      const ownVariants = new Map(existing.variants.map((v) => [v.id, v]));

      for (const [index, variant] of variants.entries()) {
        const images = variantImages[index] ?? [];
        if (variant.id === undefined || variant.id === null) {
          await createProductVariant(productId, variant, images, tx, variantData[index], productData.title);
          continue;
        }
        const variantId = Number(variant.id);
        const current = ownVariants.get(variantId);
        if (!current) {
          throw new AppError(`Variant ${variantId} does not belong to this product.`, 400);
        }
        const { sku, qty, ...fields } = variantData[index];
        if (sku) await claimSku(tx, sku, variantId);
        await tx.productVariant.update({
          where: { id: variantId },
          data: { ...fields, ...(sku && { sku }) }, // left empty: keeps the SKU it has
        });
        await changeStock(tx, current, qty, variant.qtyWas);
        if (images.length > 0) {
          await uploadVariantImages(images, productId, variantId, tx);
        }
        if (variant.attributes) await setAttributes(tx, variantId, variant.attributes);
      }
      if ((await tx.productVariant.count({ where: { productId, deletedAt: null } })) === 0) {
        throw new AppError("A product needs at least one option.", 400);
      }

      // 6. Exactly one primary image, preferring the admin's choice
      // ("new:0" is the first of the photos uploaded with this save).
      const picked = /^new:(\d+)$/.exec(body.primaryMediaId ?? "");
      await ensurePrimaryImage(tx, productId, picked ? newImageIds[picked[1]] : body.primaryMediaId);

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
  if (oldSlug && oldSlug !== product.slug) await rememberOld("product", oldSlug, productId);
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
/*
 * Adds photos to several products at once, for the bulk import. Each file's
 * field name is "photos_<product id>". A photo the product already has, by its
 * file name, is left out, so importing the same files again adds nothing.
 */
const addPhotos = async (files = []) => {
  const byProduct = new Map();
  for (const file of files) {
    const id = /^photos_([1-9]\d{0,8})$/.exec(file.fieldname)?.[1];
    if (!id) throw new AppError("The photos couldn't be matched to products. Please try again.", 400);
    if (!byProduct.has(Number(id))) byProduct.set(Number(id), []);
    byProduct.get(Number(id)).push(file);
  }
  if (byProduct.size === 0) throw new AppError("Choose at least one photo.", 400);
  const skipped = [];
  await prisma.$transaction(async (tx) => {
    for (const [productId, photos] of byProduct) {
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { productMedia: { where: { owner: "PRODUCT" }, select: { sortOrder: true, media: { select: { altText: true } } } } },
      });
      if (!product) throw new AppError("One of these products no longer exists.", 404);
      const names = new Set(product.productMedia.map((pm) => pm.media.altText));
      let sortOrder = Math.max(-1, ...product.productMedia.map((pm) => pm.sortOrder)) + 1;
      for (const file of photos) {
        if (names.has(file.originalname)) {
          skipped.push(file.path);
          continue;
        }
        names.add(file.originalname);
        const media = await mediaService.saveMedia(tx, mediaDataFromFile(file));
        await productMediaService.saveProductMedia(tx, { productId, mediaId: media.id, owner: "PRODUCT", isPrimary: false, sortOrder: sortOrder++ });
      }
      await ensurePrimaryImage(tx, productId);
    }
  }, { maxWait: 10000, timeout: 40000 });
  for (const filePath of skipped) await mediaService.deleteMediaFile(filePath);
  return { added: files.length - skipped.length };
};
const createProductVariant = async (productId, variant, images = [], tx, data, title) => {
  if (data.sku) await claimSku(tx, data.sku);
  const sku = data.sku || (await makeSku(tx, title, variant.attributes));
  const newVariant = await tx.productVariant.create({
    data: { productId, ...data, sku },
  });
  if (images.length > 0) {
    await uploadVariantImages(images, productId, newVariant.id, tx);
  }
  await setAttributes(tx, newVariant.id, variant.attributes ?? []);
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
// Reuses a name that differs only in capitals, so "red" and "Red" don't
// become two colours.
const sameName = (list, field, name) =>
  list.find((item) => item[field] === name) ?? list.find((item) => item[field].toLowerCase() === name.toLowerCase());
const findOrCreateVariantValue = async (tx, typeName, valueName) => {
  const variantType =
    sameName(await tx.variantType.findMany(), "name", typeName) ??
    (await tx.variantType.create({ data: { name: typeName } }));
  const variantValue =
    sameName(await tx.variantValue.findMany({ where: { variantTypeId: variantType.id } }), "value", valueName) ??
    (await tx.variantValue.create({
      data: { variantTypeId: variantType.id, value: valueName },
    }));
  return variantValue.id;
};
// Makes a variant's options exactly this list. Values are shared between
// products, so they are never renamed, only swapped, and dropped when nothing
// uses them any more.
const setAttributes = async (tx, variantId, attributes) => {
  const wanted = [];
  for (const attribute of attributes.map(readAttribute).filter(Boolean)) {
    wanted.push(await findOrCreateVariantValue(tx, attribute.type, attribute.value));
  }
  const current = await tx.productVariantValue.findMany({ where: { variantId }, orderBy: { id: "asc" } });
  if (current.map((c) => c.valueId).join() === wanted.join()) return;
  await tx.productVariantValue.deleteMany({ where: { variantId } });
  for (const valueId of wanted) {
    await tx.productVariantValue.create({ data: { variantId, valueId } });
  }
  await removeUnusedVariantValues(tx, current.map((c) => c.valueId).filter((id) => !wanted.includes(id)));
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
  restoreProduct,
  getOptionNames,
  quickUpdate,
  bulkUpdate,
  addPhotos,
};
