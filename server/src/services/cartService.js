const prisma = require("../config/prisma.js");
const { calculateCartSummary } = require("../helpers/cartHelper");
const { validateCoupon,validateCouponUsage,validateCouponAssignment,calculateDiscount } = require("../validators/couponValidator.js");
const AppError = require("../utils/appError.js");
const { validateVariantInventory } = require("../helpers/inventoryHelper.js");
const { MAX_LINE_QTY } = require("../validators/cartValidator.js");

const createCart = async (cartData) => {
  const userId = Number(cartData.userId);
  const { cartItems } = cartData; // checked by validators/cartValidator.js
  return await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });

    for (const item of cartItems) {
      const variantId = Number(item.variantId);
      const existingItem = await tx.cartItem.findUnique({
        where: { cartId_variantId: { cartId: cart.id, variantId } },
      });
      // Check the line's new total against stock, not just what is added.
      const lineQty = (existingItem?.qty > 0 ? existingItem.qty : 0) + item.qty;
      if (lineQty > MAX_LINE_QTY) {
        throw new AppError(`You can add up to ${MAX_LINE_QTY} of an item.`, 400);
      }
      await validateVariantInventory(tx, variantId, lineQty);

      if (existingItem) {
        await tx.cartItem.update({
          where: { id: existingItem.id },
          data: { qty: lineQty },
        });
      } else {
        await tx.cartItem.create({
          data: { cartId: cart.id, variantId, qty: item.qty },
        });
      }
    }
    return await calculateCartSummary(tx, cart.id);
  });
};
const getCart = async (userId) => {
  // Shoppers who never added anything have no cart row yet: make an empty one.
  const cart = await prisma.cart.upsert({
    where: { userId: Number(userId) },
    update: {},
    create: { userId: Number(userId) },
  });
  return calculateCartSummary(prisma, cart.id);
};
const clearCart = async (userId) => {
    const cart = await prisma.cart.findUnique({
      where: { userId },
    });

  if (!cart) {
    return {
      success: true,
      message: "Cart is already empty.",
    };
  }

  await prisma.cartItem.deleteMany({
    where: {
      cartId: cart.id,
    },
  });

  return {
    success: true,
    message: "Cart cleared successfully.",
  };
};
const updateItem = async (itemId,userId,data) => {
  const cartItem = await prisma.cartItem.findFirst({
    where: {
      id: Number(itemId),
      cart: {
        userId: Number(userId)
      }
    }
  });

  if (!cartItem) {
    throw new AppError("Cart item not found.", 404);
  }

  const qty = data.qty; // a whole number from 1 to 99 (cartValidator)
  if (cartItem.qty !== qty) {
    await validateVariantInventory(prisma, cartItem.variantId, qty);
    await prisma.cartItem.update({
      where: { id: cartItem.id },
      data: { qty },
    });
  }

  return await calculateCartSummary(prisma, cartItem.cartId);
};
const deleteItem = async (itemId,userId) => {
   const itemExist = await prisma.cartItem.findFirst({
      where : {
        id : Number(itemId),
        cart : {userId : Number(userId)}
        
      }
   })

   if (!itemExist){
      throw new AppError("Item does not exists",  400);
   }
   await prisma.cartItem.delete({
     where : {id : Number(itemId)}
   })

   const response =  await calculateCartSummary(prisma,itemExist.cartId);
   if (!response){
      throw new AppError("Cart is empty",  400);
   }
   return response;
}
const applyCoupon = async(code,userId) => {
  const cart = await getCart(Number(userId));
    if(!cart) {
        throw new AppError("Cart does not exists",400);
    }
    const coupon = await validateCoupon(prisma,code,cart.summary.subTotal);
    if(coupon) {
        if(coupon.usagePerUser){
          await validateCouponUsage(prisma,coupon.id,coupon.usagePerUser,userId);             
        }
        await validateCouponAssignment(prisma,coupon.id,userId);
        await applyCouponOnCart(prisma, coupon.id, cart.id);
    }
    return await calculateCartSummary(prisma,cart.id)
}
const applyCouponOnCart = async (db, couponId, cartId) => {
  return await db.cart.update({
    where: { id: Number(cartId) },
    data: { couponId: Number(couponId) },
  });
};
const removeCoupon = async (userId) => {
  const cart = await prisma.cart.findUnique({
    where: {
      userId: Number(userId),
    },
  });
  if (cart == null) {
    throw new AppError("Cart not found.", 404);
  }
  if (!cart.couponId) {
    throw new AppError("No coupon is applied to the cart.", 400);
  }

  await prisma.cart.update({
    where: {
      id: cart.id,
    },
    data: {
      couponId: null,
    },
  });

  return calculateCartSummary(prisma, cart.id);
};

module.exports = {
  createCart,
  getCart,
  clearCart,
  updateItem,
  deleteItem,
  applyCoupon,
  removeCoupon,
};