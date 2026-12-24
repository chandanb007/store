const prisma = require("../config/prisma.js");
const { getCart } = require("../services/cartService.js");
const { getAddress } = require("../services/addressService.js");
const { calculateCartSummary } = require("../helpers/cartHelper.js");
const { decrementInventory } = require("../helpers/inventoryHelper.js");
const { createOrder, createOrderItems } = require("../helpers/orderHelper.js");
const AppError = require("../utils/appError.js");
const { createPayment } = require("../services/paymentService.js");
const { createOrderStatusHistory } = require("../helpers/OrderStatusHistoryHelper.js");
const { validateCouponUsage, validateCouponAssignment } = require("../validators/couponValidator.js");
const { company, taxOfProducts } = require("./businessService.js");
const { findState } = require("../helpers/gst.js");
const notify = require("./notifications/notificationService.js");

const { paymentMethods } = require("./payments/paymentSettings.js");
const { checkUnpaid } = require("./payments/onlinePayment.js");

const checkout = async (data = {}, userId) => {
  userId = Number(userId);

  const paymentMethod = String(data.paymentMethod ?? "COD").toUpperCase();
  if (!paymentMethods().includes(paymentMethod)) {
    throw new AppError("This way to pay isn't available right now. Please choose another one.", 400);
  }
  if (!Number.isInteger(Number(data.addressId)) || Number(data.addressId) <= 0) {
    throw new AppError("Choose a delivery address.", 400);
  }
  // The shopper's view of the total; if prices changed since, stop and show the new total.
  const expectedTotal = data.expectedTotal === undefined ? null : Number(data.expectedTotal);

  const address = await getAddress(data.addressId, userId);
  const seller = company();
  // The state decides which GST the invoice shows.
  if (seller.gstin && !findState(address.state)) {
    throw new AppError("Choose the state in your delivery address again: we don't recognise the one saved.", 400);
  }
  const { id: cartId } = await getCart(userId);

  const orderNumber = await prisma.$transaction(async (tx) => {
    // A write first: it takes SQLite's write lock, so a second "Place order"
    // click (or another tab) waits here, then finds an empty cart and can't
    // create a duplicate order. Everything below reads a stable cart.
    await tx.cart.update({ where: { id: cartId }, data: { userId } });
    const cart = await calculateCartSummary(tx, cartId);
    if (cart.items.length === 0) {
      throw new AppError("Your cart is empty. If you just placed an order, check My Orders.", 400);
    }
    if (paymentMethod === "RAZORPAY") await checkUnpaid(tx, userId);
    const { items } = cart;
    const unavailable = items.find((item) => item.issue);
    if (unavailable) {
      throw new AppError(
        `${unavailable.product.title} (${unavailable.variant.sku}): ${unavailable.issue.toLowerCase()}. Update your cart and try again.`,
        400,
      );
    }
    const { shipping, subTotal, discount, grandTotal, coupon } = cart.summary;
    if (expectedTotal !== null && expectedTotal !== grandTotal) {
      throw new AppError(
        `Your order total changed to ₹${grandTotal.toLocaleString("en-IN")}. Please check it and place the order again.`,
        409,
      );
    }

    let couponRow = null;
    if (coupon) {
      if (coupon.issue) {
        throw new AppError(`Coupon ${coupon.code}: ${coupon.issue} Remove it from your cart to continue.`, 400);
      }
      couponRow = await tx.coupon.findUnique({ where: { code: coupon.code } });
      if (couponRow.usagePerUser) {
        await validateCouponUsage(tx, couponRow.id, couponRow.usagePerUser, userId);
      }
      await validateCouponAssignment(tx, couponRow.id, userId);
      // Count the use only while it's still under the limit.
      const counted = await tx.coupon.updateMany({
        where: {
          id: couponRow.id,
          ...(couponRow.usageLimit !== null ? { usedCount: { lt: couponRow.usageLimit } } : {}),
        },
        data: { usedCount: { increment: 1 } },
      });
      if (counted.count === 0) {
        throw new AppError(`Coupon ${coupon.code} has just been fully used. Remove it from your cart to continue.`, 400);
      }
    }

    const order = await createOrder(tx, {
      userId,
      fullName: [address.firstName, address.lastName].filter(Boolean).join(" "),
      phone: address.mobile,
      addressLine1: address.address1,
      addressLine2: address.address2 || null,
      city: address.city,
      state: address.state,
      postalCode: address.postalCode,
      country: address.country,
      subtotal: subTotal,
      shippingCharge: shipping,
      discount,
      grandTotal,
      couponCode: couponRow?.code ?? null,
      couponName: couponRow?.name ?? null,
      ...(seller.gstin && { sellerGstin: seller.gstin, sellerState: seller.state }),
    });
    const orderNumber = `ORD${String(order.id).padStart(8, "0")}`;
    await tx.order.update({ where: { id: order.id }, data: { orderNumber } });

    await createOrderItems(tx, order.id, items, await taxOfProducts(tx, items.map((item) => item.product.id)));
    if (couponRow) {
      await tx.couponUsage.create({ data: { couponId: couponRow.id, userId, orderId: order.id } });
    }
    // Conditional decrement: fails the whole order if stock ran out meanwhile.
    await decrementInventory(tx, order.id, items);
    await createPayment(tx, { orderId: order.id, paymentMethod, amount: grandTotal });
    await createOrderStatusHistory(tx, { orderId: order.id, status: "PENDING", remarks: "Order placed" });
    await tx.cartItem.deleteMany({ where: { cartId } });
    await tx.cart.update({ where: { id: cartId }, data: { couponId: null } });

    return orderNumber;
  });
  // Only after the order is saved: a failed order sends nothing. An order to
  // pay online is confirmed once it is paid (see onlinePayment.js).
  if (paymentMethod === "COD") notify.orderPlaced(orderNumber);
  return orderNumber;
};

// What the checkout page needs in one call: the cart with fresh prices,
// stock and coupon checks, plus the payment methods that work.
const getCheckoutSummary = async (userId) => {
  const cart = await getCart(Number(userId));
  return { ...cart, paymentMethods: paymentMethods(), pricesIncludeGst: Boolean(company().gstin) };
};

module.exports = {
  checkout,
  getCheckoutSummary,
};
