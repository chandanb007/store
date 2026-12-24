import api from "./api";

// For shoppers: only published pages.
export const getPolicies = () => api.get("/policies");
export const getPolicy = (key) => api.get(`/policies/${encodeURIComponent(key)}`);

// For the owner.
const base = "/admin/policies";
export const getOverview = () => api.get(base);
export const saveDetails = (details) => api.put(`${base}/details`, details);
export const saveText = (key, text) => api.put(`${base}/${key}`, { text });
export const publish = (keys) => api.post(`${base}/publish`, { keys });
export const unpublish = (key) => api.delete(`${base}/${key}/published`);
