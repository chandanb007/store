import api from "./api";

const base = "/admin/business";
export const getOverview = () => api.get(base);
export const saveDetails = (details) => api.put(`${base}/details`, details);
export const saveCategories = (categories) => api.put(`${base}/categories`, { categories });
