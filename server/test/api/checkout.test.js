const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startStore } = require("../helpers/app");

describe("/api/checkout", () => {
  let api;
  let prisma;
  let make;
  let shopper;
  let home;
  before(async () => { ({ api, prisma, make } = await startStore()); });
  beforeEach(async () => {
    shopper = await make.customer();
    home = await make.address(shopper);
  });
  const checkout = (body = {}, as = shopper) => api.post("/api/checkout", { as, body: { addressId: home.id, paymentMethod: "COD", ...body } });
  const ordersOf = (user) => prisma.order.count({ where: { userId: user.id } });

  it("GET shows the cart, the total and the ways to pay", async () => {
    await make.fillCart(shopper, [[await make.product({ price: 700 }), 2]]);
    const { data } = await api.get("/api/checkout", { as: shopper });
    assert.equal(data.summary.grandTotal, 1500);
    assert.deepEqual(data.paymentMethods, ["COD"]);
    assert.equal(data.pricesIncludeGst, false);
  });

  it("places an order with the right amounts, address and history", async () => {
    const [lamp, vase] = [await make.product({ price: 1000, discountedPrice: 800, qty: 5 }), await make.product({ price: 250, qty: 9 })];
    const coupon = await make.coupon({ discountType: "PERCENTAGE", discountValue: 10 });
    await make.fillCart(shopper, [[lamp, 2], [vase, 1]]);
    await api.post("/api/cart/coupon", { as: shopper, body: { code: coupon.code } });
    const reply = await checkout({ expectedTotal: 1765 });
    assert.equal(reply.status, 201);

    const order = await make.loadOrder({ orderNumber: reply.data });
    assert.equal(order.orderNumber, `ORD${String(order.id).padStart(8, "0")}`);
    assert.deepEqual([order.subtotal, order.discount, order.shippingCharge, order.grandTotal], [1850, 185, 100, 1765]);
    assert.deepEqual([order.userId, order.status, order.couponCode], [shopper.id, "PENDING", coupon.code]);
    assert.deepEqual([order.fullName, order.phone, order.city, order.postalCode], ["Asha Rao", "9876543210", "Pune", "411001"]);
    assert.deepEqual(order.items.map((i) => [i.variantSku, i.qty, i.unitPrice, i.totalPrice]).sort(), [[lamp.sku, 2, 800, 1600], [vase.sku, 1, 250, 250]].sort());
    assert.deepEqual([order.payment.paymentMethod, order.payment.paymentStatus, order.payment.amount], ["COD", "PENDING", 1765]);
    assert.deepEqual(order.orderStatusHistory.map((h) => h.status), ["PENDING"]);

    assert.equal(await make.stockOf(lamp), 3);
    const [moved] = await prisma.inventoryTransaction.findMany({ where: { orderId: order.id, variantId: lamp.id } });
    assert.deepEqual([moved.qty, moved.type], [-2, "SALE"]);
    assert.equal((await prisma.coupon.findUnique({ where: { id: coupon.id } })).usedCount, 1);
    assert.equal(order.couponUsage[0].userId, shopper.id);
    const cart = (await api.get("/api/cart", { as: shopper })).data;
    assert.equal(cart.items.length, 0);
    assert.equal(cart.summary.coupon, null);
  });
  it("ignores prices and totals sent by the browser", async () => {
    await make.fillCart(shopper, [[await make.product({ price: 900 }), 1]]);
    const { data } = await checkout({ grandTotal: 1, discount: 899, shippingCharge: 0, userId: 1, status: "PAID" });
    const order = await make.loadOrder({ orderNumber: data });
    assert.deepEqual([order.grandTotal, order.discount, order.userId, order.status], [1000, 0, shopper.id, "PENDING"]);
  });
  it("keeps the order as it was, even if the product or address changes later", async () => {
    const lamp = await make.product({ price: 900 });
    await make.fillCart(shopper, [[lamp, 1]]);
    const { data } = await checkout();
    await prisma.productVariant.update({ where: { id: lamp.id }, data: { price: 5000 } });
    await api.put(`/api/addresses/${home.id}`, { as: shopper, body: { city: "Delhi" } });
    const order = await make.loadOrder({ orderNumber: data });
    assert.deepEqual([order.items[0].unitPrice, order.city], [900, "Pune"]);
  });

  it("refuses an empty cart, a missing address and an unknown way to pay", async () => {
    assert.match((await checkout()).message, /cart is empty/);
    await make.fillCart(shopper, [[await make.product(), 1]]);
    for (const addressId of [undefined, null, 0, -1, "abc", 1.5]) assert.equal((await checkout({ addressId })).status, 400, String(addressId));
    for (const paymentMethod of ["RAZORPAY", "STRIPE", "FREE"]) assert.equal((await checkout({ paymentMethod })).status, 400, paymentMethod);
    assert.equal(await ordersOf(shopper), 0);
  });
  it("can't deliver to someone else's or a deleted address", async () => {
    await make.fillCart(shopper, [[await make.product(), 1]]);
    assert.equal((await checkout({ addressId: (await make.address(await make.customer())).id })).status, 404);
    await api.delete(`/api/addresses/${home.id}`, { as: shopper });
    assert.equal((await checkout()).status, 404);
    assert.equal(await ordersOf(shopper), 0);
  });
  it("stops when the total changed since the shopper saw it", async () => {
    const lamp = await make.product({ price: 500 });
    await make.fillCart(shopper, [[lamp, 1]]);
    await prisma.productVariant.update({ where: { id: lamp.id }, data: { price: 650 } });
    const reply = await checkout({ expectedTotal: 600 });
    assert.equal(reply.status, 409);
    assert.match(reply.message, /₹750/);
    assert.equal(await make.stockOf(lamp), 10);
    assert.equal((await checkout({ expectedTotal: 750 })).status, 201);
  });
  it("stops when an item was sold out or removed meanwhile, and changes nothing", async () => {
    const [lamp, vase] = [await make.product(), await make.product()];
    await make.fillCart(shopper, [[lamp, 1], [vase, 1]]);
    await prisma.productVariant.update({ where: { id: vase.id }, data: { qty: 0 } });
    assert.match((await checkout()).message, /out of stock/);
    await prisma.productVariant.update({ where: { id: vase.id }, data: { qty: 5, isEnabled: false } });
    assert.match((await checkout()).message, /no longer available/);
    assert.equal(await make.stockOf(lamp), 10);
    assert.equal(await ordersOf(shopper), 0);
  });
  it("stops when the coupon ended meanwhile", async () => {
    const coupon = await make.coupon();
    await make.fillCart(shopper, [[await make.product(), 1]]);
    await api.post("/api/cart/coupon", { as: shopper, body: { code: coupon.code } });
    await prisma.coupon.update({ where: { id: coupon.id }, data: { endDate: new Date(Date.now() - 1000) } });
    assert.match((await checkout()).message, /expired/);
    assert.equal((await prisma.coupon.findUnique({ where: { id: coupon.id } })).usedCount, 0);
  });

  it("a double click places one order", async () => {
    const lamp = await make.product();
    await make.fillCart(shopper, [[lamp, 2]]);
    const replies = await Promise.all([checkout(), checkout(), checkout()]);
    assert.deepEqual(replies.map((r) => r.status).sort(), [201, 400, 400]);
    assert.equal(await ordersOf(shopper), 1);
    assert.equal(await make.stockOf(lamp), 8);
  });
  it("the last item is sold once", async () => {
    const lamp = await make.product({ qty: 1 });
    const shoppers = await Promise.all([1, 2, 3].map(() => make.customer()));
    const homes = [];
    for (const s of shoppers) { await make.fillCart(s, [[lamp, 1]]); homes.push(await make.address(s)); }
    const replies = await Promise.all(shoppers.map((s, i) => checkout({ addressId: homes[i].id }, s)));
    assert.deepEqual(replies.map((r) => r.status).sort(), [201, 400, 400]);
    assert.equal(await make.stockOf(lamp), 0);
  });
  it("the last use of a coupon is given once", async () => {
    const coupon = await make.coupon({ usageLimit: 1 });
    const shoppers = [await make.customer(), await make.customer()];
    const homes = [];
    for (const s of shoppers) {
      await make.fillCart(s, [[await make.product(), 1]]);
      homes.push(await make.address(s));
      assert.equal((await api.post("/api/cart/coupon", { as: s, body: { code: coupon.code } })).status, 200);
    }
    const replies = await Promise.all(shoppers.map((s, i) => checkout({ addressId: homes[i].id }, s)));
    assert.deepEqual(replies.map((r) => r.status).sort(), [201, 400]);
    assert.equal((await prisma.coupon.findUnique({ where: { id: coupon.id } })).usedCount, 1);
  });
});
