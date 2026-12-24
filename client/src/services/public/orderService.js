import api from "../api";
const resourceBaseUrl = "order"
export const getOrderData = (orderNumber) => {
  return api.get(`/${resourceBaseUrl}/details/${orderNumber}`);
};

// Possible until the store confirms the order. Puts its stock back.
export const cancelOrder = (orderId) => {
  return api.patch(`/${resourceBaseUrl}/${orderId}/status`, {}, { timeout: 30000 });
};
export const getOrders = () => {
  return api.get(`/${resourceBaseUrl}`);
};
// Order status for the tracking page. `code` comes from the invoice's QR link
// and works without signing in.
export const getTracking = (orderNumber, code) => {
  return api.get(`/tracking/${encodeURIComponent(orderNumber)}`, { params: code ? { t: code } : {} });
};
// The PDF invoice: shoppers get their own orders', admins any order's.
// Allows extra time, as the server starts its PDF engine on first use.
export const getInvoice = (orderId) => {
  return api.get(`/${resourceBaseUrl}/${orderId}/invoice`, { responseType: "blob", timeout: 60000 });
};
export const getOrder = (orderId) => {
  return api.get(`/${resourceBaseUrl}/${orderId}`);
};
