import api from "../api";
const resourceBaseUrl = "admin/orders"
export const getOrders = (filters) => {
  const queryString = filters ? new URLSearchParams(filters).toString() : ""; 
  return api.get(`/${resourceBaseUrl}?${queryString}`);
};
export const getOrder = (orderId) => {
  return api.get(`/${resourceBaseUrl}/${orderId}`);
};
// Status, payment status, items, discount, shipping and a remark in one save.
export const updateOrder = (orderId, data) => {
  return api.patch(`/${resourceBaseUrl}/${orderId}`, data);
};
