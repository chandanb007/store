import api from "../api";

const base = "/admin/backups";
export const getBackups = () => api.get(base);
export const backUpNow = () => api.post(base, {});
export const saveSchedule = (schedule) => api.put(`${base}/schedule`, schedule);
export const download = (name) => api.get(`${base}/${encodeURIComponent(name)}/download`, { responseType: "blob" });
/** What restoring it would change. */
export const checkRestore = (name) => api.get(`${base}/${encodeURIComponent(name)}/check`);
export const restore = (name) => api.post(`${base}/${encodeURIComponent(name)}/restore`, { confirm: "RESTORE" });
export const remove = (name) => api.delete(`${base}/${encodeURIComponent(name)}`);
