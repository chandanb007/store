import api from "../api";

const base = "/admin/cache";
export const getCaches = () => api.get(base);
/** caches: the keys to clear, such as ["photos", "invoices"]. */
export const clearCaches = (caches) => api.post(`${base}/clear`, { caches }, { withCredentials: true }); // without it the browser keeps its copies
