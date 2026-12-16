import api from "../api";

// type: sales | products | inventory | customers | coupons | operations
export const getReport = (type, params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== "" && value !== null && value !== undefined),
  ).toString();
  return api.get(`/admin/reports/${type}?${query}`);
};
