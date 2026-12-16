const AppError = require("../utils/appError");

const validateCartInventory = async (db, cart) => {
  for (const item of cart.items) {
    if (item.variant.qty < item.qty) {
      throw new AppError(
        `${item.variant.sku} has only ${item.variant.qty} items left.`,
        400,
      );
    }
  }
  return true;
};
// Can `qty` of this variant be put in a cart? `qty` is the line's total, not
// just what is being added.
const validateVariantInventory = async (db, variantId, qty) => {
  const variant = await db.productVariant.findUnique({
    where: {
      id: Number(variantId),
    },
    include: { product: { select: { title: true, isEnabled: true, deletedAt: true } } },
  });

  if (!variant) {
    throw new AppError("Variant not found.", 404);
  }

  const purchasable =
    variant.isEnabled && !variant.deletedAt && variant.product.isEnabled && !variant.product.deletedAt;
  if (!purchasable) {
    throw new AppError(`${variant.product.title} is no longer available.`, 400);
  }

  if (variant.qty <= 0) {
    throw new AppError(`${variant.product.title} is out of stock.`, 400);
  }

  if (variant.qty < qty) {
    throw new AppError(`Only ${variant.qty} of ${variant.product.title} left in stock.`, 400);
  }

  return variant;
};
const decrementInventory = async (db, orderId, cartItems) => {
  for (const item of cartItems) {
    const result = await db.productVariant.updateMany({
      where: {
        id: item.variant.id,
        qty: {
          gte: item.qty,
        },
      },
      data: {
        qty: {
          decrement: item.qty,
        },
      },
    });

    if (result.count === 0) {
      throw new AppError(`Insufficient stock for SKU ${item.variant.sku}`, 400);
    }
    await db.inventoryTransaction.create({
      data: {
        productId: item.product.id,
        variantId: item.variant.id,
        orderId,
        qty: -item.qty,
        type: "SALE",
      },
    });
  }
};
// Puts the stock of a cancelled order's items back. Takes order items
// (variantId, productId, qty), not cart items.
const incrementInventory = async (db, orderId, orderItems) => {
  for (const item of orderItems) {
    if (!item.variantId) {
      continue; // the variant no longer exists, so there is no stock to restore
    }
    await db.productVariant.update({
      where: { id: item.variantId },
      data: {
        qty: {
          increment: item.qty,
        },
      },
    });
    await db.inventoryTransaction.create({
      data: {
        productId: item.productId,
        variantId: item.variantId,
        orderId,
        qty: item.qty,
        type: "RETURN",
      },
    });
  }
};

const hasInventoryHistory = async (db, variantId) => {
  const inventoryData = await db.inventoryTransaction.count({
    where: { variantId: Number(variantId) },
  });
  return inventoryData > 0 ? true : false;
};

module.exports = {
  validateCartInventory,
  decrementInventory,
  validateVariantInventory,
  incrementInventory,
  hasInventoryHistory,
};
