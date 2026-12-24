const createOrder = async (db, data) => {
  return await db.order.create({
    data,
  });
};
const createOrderItems = async (db, orderId, items, taxes = new Map()) => {
  return await db.OrderItem.createMany({
    data: items.map((item) => ({
      orderId: orderId,
      productId: item.product.id,
      variantId: item.variant.id,
      productTitle: item.product.title,
      variantSku: item.variant.sku,
      qty: item.qty,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
      ...taxes.get(item.product.id),
    })),
  });
};
const hasOrderHistory = async (db, productId, variantId) => {
  const orderHistory = await db.OrderItem.count({
    where: { variantId: Number(variantId), productId: Number(productId) },
  });
  return orderHistory > 0 ? true : false;
};

module.exports = {
  createOrder,
  createOrderItems,
  hasOrderHistory,
};
