const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");
const { buildMediaUrl } = require("../helpers/urlHelper.js");

const MAX_ITEMS = 200;

const firstImage = { select: { media: { select: { storageKey: true } } }, take: 1 };
const VARIANT_SELECT = {
  id: true,
  sku: true,
  price: true,
  discountedPrice: true,
  qty: true,
  isEnabled: true,
  deletedAt: true,
  variantValues: { select: { value: { select: { value: true } } } },
  productMedia: firstImage,
  product: {
    select: {
      id: true,
      title: true,
      slug: true,
      isEnabled: true,
      deletedAt: true,
      category: { select: { isEnabled: true, deletedAt: true } },
      productMedia: { where: { owner: "PRODUCT" }, ...firstImage },
    },
  },
};

// Only options the store currently sells can be saved.
const SELLABLE = {
  isEnabled: true,
  deletedAt: null,
  product: { isEnabled: true, deletedAt: null, category: { isEnabled: true, deletedAt: null } },
};
const isSellable = ({ product, ...variant }) =>
  [variant, product, product.category].every((x) => x.isEnabled && !x.deletedAt);

// What the wishlist screens show: current price and stock, never saved copies.
const toItem = (variant, addedAt = null) => ({
  variantId: variant.id,
  productId: variant.product.id,
  title: variant.product.title,
  slug: variant.product.slug,
  sku: variant.sku,
  options: variant.variantValues.map((v) => v.value.value).join(" / "),
  image: buildMediaUrl(
    variant.productMedia[0]?.media?.storageKey ?? variant.product.productMedia[0]?.media?.storageKey,
  ),
  price: variant.price,
  discountedPrice: variant.discountedPrice,
  qty: variant.qty,
  available: isSellable(variant),
  addedAt,
});

const getWishList = async (userId) => {
  const items = await prisma.wishListItem.findMany({
    where: { wishList: { userId: Number(userId) } },
    select: { createdAt: true, variant: { select: VARIANT_SELECT } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return items.map((item) => toItem(item.variant, item.createdAt));
};

// Saves one or more options. Already saved ones are left as they are, so it's
// safe to repeat. Options no longer sold are skipped if others can be saved.
const addItems = async (userId, variantIds) => {
  await prisma.$transaction(async (tx) => {
    const sellable = await tx.productVariant.findMany({
      where: { id: { in: variantIds }, ...SELLABLE },
      select: { id: true },
    });
    if (!sellable.length) {
      throw new AppError("This product is no longer available.", 404);
    }
    const { id: wishListId } = await tx.wishList.upsert({
      where: { userId: Number(userId) },
      update: {},
      create: { userId: Number(userId) },
    });
    for (const { id: productVariantId } of sellable) {
      await tx.wishListItem.upsert({
        where: { wishListId_productVariantId: { wishListId, productVariantId } },
        update: {},
        create: { wishListId, productVariantId },
      });
    }
    if ((await tx.wishListItem.count({ where: { wishListId } })) > MAX_ITEMS) {
      throw new AppError(`A wishlist can hold up to ${MAX_ITEMS} items. Remove some first.`, 400);
    }
  });
  return getWishList(userId);
};

// Removing something that's already gone is fine.
const removeItem = async (userId, variantId) => {
  await prisma.wishListItem.deleteMany({
    where: { productVariantId: variantId, wishList: { userId: Number(userId) } },
  });
  return getWishList(userId);
};

// Current details for a signed-out shopper's list, which lives in their browser.
const getDetails = async (variantIds) => {
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds }, ...SELLABLE },
    select: VARIANT_SELECT,
  });
  return variants.map((variant) => toItem(variant));
};

module.exports = { getWishList, addItems, removeItem, getDetails, MAX_ITEMS };
