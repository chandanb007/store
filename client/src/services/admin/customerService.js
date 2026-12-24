import api from "../api";

const resourceBaseUrl = "admin/customers";

export const getCustomers = (filters = {}) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value !== "" && value !== null && value !== undefined),
  ).toString();
  return api.get(`/${resourceBaseUrl}?${query}`);
};

// A short search (name and email only), for choosing who gets a coupon.
export const findCustomers = (search) => api.get(`/${resourceBaseUrl}/find`, { params: { search } });
export const getCustomer = (id) => api.get(`/${resourceBaseUrl}/${id}`);

export const setCustomerStatus = (id, isEnabled) =>
  api.patch(`/${resourceBaseUrl}/${id}/status`, { isEnabled });

// For anyone the viewer may see: staff only for customers, the owner for everyone.
export const uploadPhoto = (id, file) => {
  const form = new FormData();
  form.append("image", file, "photo");
  return api.post(`/${resourceBaseUrl}/${id}/photo`, form, { headers: { "Content-Type": "multipart/form-data" }, timeout: 120000 });
};
export const removePhoto = (id) => api.delete(`/${resourceBaseUrl}/${id}/photo`);
