import api from "../api";

const resourceBaseUrl = "admin/customers";

export const getCustomers = (filters = {}) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value !== "" && value !== null && value !== undefined),
  ).toString();
  return api.get(`/${resourceBaseUrl}?${query}`);
};

export const getCustomer = (id) => api.get(`/${resourceBaseUrl}/${id}`);

export const setCustomerStatus = (id, isEnabled) =>
  api.patch(`/${resourceBaseUrl}/${id}/status`, { isEnabled });
