import api from "../api";

const resourceBaseUrl = "/admin/coupon";

export const getCoupons = (filters = {}) =>
  api.get(resourceBaseUrl, {
    params: Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== "" && value != null)),
  });
export const getCoupon = (id) => api.get(`${resourceBaseUrl}/${id}`);
export const createCoupon = (data) => api.post(resourceBaseUrl, data);
export const updateCoupon = (id, data) => api.put(`${resourceBaseUrl}/${id}`, data);
export const setCouponStatus = (id, isEnabled) => api.put(`${resourceBaseUrl}/${id}/status`, { isEnabled });
export const deleteCoupon = (id) => api.delete(`${resourceBaseUrl}/${id}`);
