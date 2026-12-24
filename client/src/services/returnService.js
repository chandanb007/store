import api from "./api";

// The customer's own returns.
export const createReturn = (orderId, details, photos) => {
  const form = new FormData();
  form.append("data", JSON.stringify(details));
  photos.forEach((photo) => form.append("photos", photo, photo.name));
  return api.post(`/returns/order/${orderId}`, form, { headers: { "Content-Type": "multipart/form-data" }, timeout: 120000 });
};
export const cancelReturn = (id) => api.post(`/returns/${id}/cancel`);
export const getPhoto = (id, index) => api.get(`/returns/${id}/photos/${index}`, { responseType: "blob", timeout: 60000 });
export const getCreditNote = (id) => api.get(`/returns/${id}/credit-note`, { responseType: "blob", timeout: 60000 });

// The store's side. `step` is approve, reject, receive or refund.
export const getReturns = (params) => api.get("/admin/returns", { params });
export const getWaiting = () => api.get("/admin/returns/count");
export const takeStep = (id, step, body = {}) => api.post(`/admin/returns/${id}/${step}`, body);
