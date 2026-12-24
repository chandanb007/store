/*
 * What a staff account can be given access to. The owner (role ADMIN) can do
 * everything. Some things are never given to staff: staff accounts,
 * policy pages, notification settings (whoever controls the email provider could read
 * password reset links, the owner's included), and other owners' accounts.
 */
const AREAS = [
  { key: "orders", label: "Orders", description: "See and update every order, print invoices. Shows customers' names, phones and addresses." },
  { key: "products", label: "Products and categories", description: "Add, change, import and delete products, prices, stock and categories." },
  { key: "customers", label: "Customers", description: "See customers' details and history, block and unblock them." },
  { key: "reviews", label: "Reviews", description: "Read all reviews, hide and show them." },
  { key: "coupons", label: "Coupons", description: "Create, change and delete discount codes." },
  { key: "messages", label: "Bulk messages", description: "Send emails and SMS to all your customers." },
  { key: "reports", label: "Sales figures", description: "Stats Overview and Reports Hub: revenue, best sellers and top customers." },
  { key: "theme", label: "Theme and styling", description: "Change the store's name, colours and home page." },
];
const AREA_KEYS = AREAS.map((area) => area.key);

// Stored as text such as "orders,products". Anything unknown gives no access.
const readAreas = (stored) => String(stored ?? "").split(",").filter((key) => AREA_KEYS.includes(key));
const writeAreas = (keys) => AREA_KEYS.filter((key) => keys.includes(key)).join(",");

/** The areas a user can open, from their database row. */
const areasOf = (user) => {
  if (user?.role === "ADMIN") return [...AREA_KEYS];
  return user?.role === "STAFF" ? readAreas(user.permissions) : [];
};

/** Whether a signed-in user (req.user) can work in an area. */
const can = (user, area) => user?.role === "ADMIN" || (user?.role === "STAFF" && user.areas?.includes(area) === true);

module.exports = { AREAS, AREA_KEYS, writeAreas, areasOf, can };
