const { buildMediaUrl } = require("../helpers/urlHelper.js");

// Flat delivery charge on every order (only a FREE_SHIPPING coupon removes it).
const SHIPPING_CHARGE = 100;

// Why a coupon on the cart can't be used right now, or null if it can.
// (Per-customer limits and assignments are checked when applying and at checkout.)
const couponIssue = (coupon, subTotal, now = new Date()) => {
  if (!coupon.isEnabled) return "This coupon has been switched off.";
  if (coupon.startDate > now) return "This coupon isn't active yet.";
  if (coupon.endDate < now) return "This coupon has expired.";
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) return "This coupon has been fully used.";
  if (coupon.minimumAmount !== null && subTotal < coupon.minimumAmount) {
    return `Add ₹${(coupon.minimumAmount - subTotal).toLocaleString("en-IN")} more to use this coupon (minimum ₹${coupon.minimumAmount.toLocaleString("en-IN")}).`;
  }
  return null;
};

const calculateCartSummary = async (db,cartId) => {
  const cart = await db.cart.findUnique({
    where: {
      id: cartId,
    },
    include: {
      items: {
        include: {
          variant: {
            include: {
              productMedia: {
                include: {
                  media : true,
                }
              },
              product: {
                include: {
                  category: true
                }
              },
            },
          },
        },
      },
      coupon: true,
    },
  });

  let subTotal = 0;
  const items = cart.items.map((item) => {
    const unitPrice = item.variant.discountedPrice ?? item.variant.price;
    const totalPrice = unitPrice * item.qty;
    // Rows saved before quantities were validated may be 0 or negative:
    // they never count toward the total, and checkout refuses them.
    const validQty = Number.isInteger(item.qty) && item.qty >= 1;
    if (validQty) subTotal += totalPrice;
    const { variant } = item;
    const purchasable =
      variant.isEnabled && !variant.deletedAt && variant.product.isEnabled && !variant.product.deletedAt;
    return {
      id: item.id,
      qty: item.qty,
      unitPrice,
      totalPrice,
      // Can this line be ordered as it is? (checked again at checkout)
      stock: variant.qty,
      issue: !validQty
        ? "Invalid quantity"
        : !purchasable
        ? "No longer available"
        : variant.qty <= 0
          ? "Out of stock"
          : variant.qty < item.qty
            ? `Only ${variant.qty} left`
            : null,
      product: {
        id: item.variant.product.id,
        title: item.variant.product.title,
        category: item.variant.product.category.name,
      },
      variant: {
        id: item.variant.id,
        sku: item.variant.sku,
        price : item.variant.price,
        discountedPrice: item.variant.discountedPrice,
        image : item?.variant?.productMedia[0]?.media?.url ? buildMediaUrl(item.variant.productMedia[0].media.url) :"",
      },
    };
  });
  let discount = 0;
  let shipping = subTotal > 0 ? SHIPPING_CHARGE : 0;
  let totalSavings = 0;
  const issue = cart.coupon ? couponIssue(cart.coupon, subTotal) : null;
  // A coupon that no longer qualifies stays on the cart (so the shopper
  // sees why) but takes nothing off.
  if (cart.coupon && !issue) {
    const { maximumDiscount, discountType, discountValue } = cart.coupon;
    if (discountType === "FIXED") {
      discount = discountValue;
    } else if (discountType === "PERCENTAGE") {
      // Whole rupees: prices and order totals are stored as integers.
      discount = Math.round((subTotal * discountValue) / 100);
      if (maximumDiscount && discount > maximumDiscount) {
        discount = maximumDiscount;
      }
    } else if (discountType === "FREE_SHIPPING") {
      totalSavings += shipping;
      shipping = 0;
    }
    // Never take off more than the items cost.
    discount = Math.min(Math.max(discount, 0), subTotal);
    totalSavings += discount;
  }
  const grandTotal = subTotal - discount + shipping;
  return {
    id: cart.id,
    userId: cart.userId,
    items,
    summary: {
      subTotal,
      shipping,
      discount,
      coupon: cart.coupon
        ? {
            code: cart.coupon.code,
            name: cart.coupon.name,
            description: cart.coupon.description,
            discountType: cart.coupon.discountType,
            minimumAmount: cart.coupon.minimumAmount,
            issue,
          }
        : null,
      itemCount: items.reduce((count, item) => count + item.qty, 0),
      hasIssues: Boolean(issue) || items.some((item) => item.issue),
      totalSavings,
      grandTotal,
    },
  };
};
const clearCart = async (db, cartId) => {
  await db.cartItem.deleteMany({
    where: {
      cartId,
    },
  });

  await db.cart.update({
    where: {
      id: cartId,
    },
    data: {
      couponId: null,
    },
  });
};
module.exports = {
  calculateCartSummary,
  clearCart,
  couponIssue,
  SHIPPING_CHARGE,
};
