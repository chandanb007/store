// What a signed-in user can open in the admin panel. The server checks every
// request itself: this only decides what is worth showing.
export const isOwner = (user) => user?.role === "ADMIN";
export const isTeam = (user) => user?.role === "ADMIN" || user?.role === "STAFF";
export const can = (user, area) => isOwner(user) || (user?.role === "STAFF" && user.areas?.includes(area) === true);

// Admin pages and the area each belongs to. "owner" is never given to staff.
const PAGES = {
  dashboard: "reports",
  products: "products",
  categories: "products",
  orders: "orders",
  returns: "orders",
  customers: "customers",
  reviews: "reviews",
  coupons: "coupons",
  notifications: "owner",
  campaigns: "messages",
  reports: "reports",
  theme: "theme",
  staff: "owner",
  backups: "owner",
  seo: "owner",
  policies: "owner",
  business: "owner",
  payments: "owner",
  tests: "owner", // only in developer mode: AdminLayout asks the server
  cache: "owner", // the same
};
/** Whether a user can open an address such as /admin/orders?status=PAID. */
export const canOpen = (user, path) => {
  const area = PAGES[/^\/admin\/([a-z]+)/.exec(path)?.[1]];
  return area === "owner" ? isOwner(user) : Boolean(area) && can(user, area);
};
