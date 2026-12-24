const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

/** Sample data. Each call makes something new, so tests don't depend on each other. */
const PASSWORD = "Correct-horse-1";
let passwordHash;
let count = 0;
const next = () => { count += 1; return count; };
const DAY = 86400000;

module.exports = (prisma, api) => {
  const { passwordStamp } = require("../../src/helpers/passwordStamp");
  const tokenFor = (user) => jwt.sign({ userId: user.id, role: user.role, pv: passwordStamp(user.password) }, process.env.JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });

  const user = async (values = {}) => {
    // A quick hash: the store's own is slow on purpose, about a second each.
    // Signing in replaces it with a strong one, as for old accounts.
    passwordHash ??= bcrypt.hashSync(PASSWORD, 4);
    const n = next();
    const row = await prisma.user.create({ data: { firstName: "Test", lastName: `Person ${n}`, email: `person${n}@example.com`, password: passwordHash, ...values } });
    return { ...row, token: tokenFor(row) };
  };
  const customer = (values) => user(values);
  const owner = (values) => user({ role: "ADMIN", ...values });
  /** make.staff("orders", "products") */
  const staff = (...areas) => user({ role: "STAFF", permissions: areas.join(",") });

  const addressFields = (values = {}) => ({
    firstName: "Asha", lastName: "Rao", mobile: "9876543210", address1: "12 Lake Road", city: "Pune", state: "Maharashtra", postalCode: "411001", ...values,
  });
  const address = (owner_, values) => prisma.address.create({ data: { country: "India", isDefault: true, ...addressFields(values), userId: owner_.id } });

  const category = (values = {}) => {
    const n = next();
    return prisma.category.create({ data: { name: `Category ${n}`, slug: `category-${n}`, isEnabled: true, ...values } });
  };
  /** A product with one variant. Returns the variant, with `product` inside. */
  const product = async ({ price = 1000, discountedPrice = null, qty = 10, enabled = true, variant = {}, ...values } = {}) => {
    const n = next();
    const categoryId = values.categoryId ?? (await category()).id;
    const row = await prisma.product.create({
      data: {
        title: `Product ${n}`, slug: `product-${n}`, description: "A test product", isEnabled: enabled, ...values, categoryId,
        variants: { create: { sku: `SKU-${n}`, price, discountedPrice, qty, ...variant } },
      },
      include: { variants: true },
    });
    const { variants, ...rest } = row;
    return { ...variants[0], product: rest };
  };

  const couponFields = (values = {}) => ({
    code: `CODE${next()}`, name: "Test coupon", discountType: "FIXED", discountValue: 100,
    startDate: new Date(Date.now() - DAY).toISOString(), endDate: new Date(Date.now() + DAY).toISOString(), ...values,
  });
  const coupon = (values) => prisma.coupon.create({ data: couponFields(values) });

  /** Puts [[variant, qty], ...] in a customer's cart. */
  const fillCart = async (shopper, lines) => {
    const reply = await api.post("/api/cart", { as: shopper, body: { cartItems: lines.map(([variant, qty]) => ({ variantId: variant.id, qty })) } });
    if (reply.status !== 201) throw new Error(`The cart wasn't filled: ${reply.message}`);
    return reply.data;
  };

  /**
   * An order placed through the real checkout. `status` moves it on as the
   * store would. Returns the order's row with items and payment.
   */
  const order = async ({ shopper, lines, status = "PENDING", paymentMethod = "COD", couponCode, address: where } = {}) => {
    const buyer = shopper ?? (await customer());
    await fillCart(buyer, lines ?? [[await product(), 1]]);
    if (couponCode) {
      const applied = await api.post("/api/cart/coupon", { as: buyer, body: { code: couponCode } });
      if (applied.status !== 200) throw new Error(`The coupon wasn't applied: ${applied.message}`);
    }
    const { id: addressId } = where ?? (await address(buyer));
    const placed = await api.post("/api/checkout", { as: buyer, body: { addressId, paymentMethod } });
    if (placed.status !== 201) throw new Error(`The order wasn't placed: ${placed.message}`);
    const row = await loadOrder({ orderNumber: placed.data });
    if (status !== "PENDING") {
      const moved = await api.patch(`/api/admin/orders/${row.id}`, { as: await staff("orders"), body: { status } });
      if (moved.status !== 200) throw new Error(`The order wasn't moved to ${status}: ${moved.message}`);
    }
    return { ...(await loadOrder({ id: row.id })), shopper: buyer };
  };
  const loadOrder = (where) => prisma.order.findUnique({
    where, include: { items: { orderBy: { id: "asc" } }, payment: { include: { refunds: { orderBy: { id: "asc" } } } }, orderStatusHistory: { orderBy: { id: "asc" } }, couponUsage: true },
  });
  const stockOf = async (variant) => (await prisma.productVariant.findUnique({ where: { id: variant.id } })).qty;

  return { PASSWORD, DAY, tokenFor, user, customer, owner, staff, addressFields, address, category, product, couponFields, coupon, fillCart, order, loadOrder, stockOf };
};
