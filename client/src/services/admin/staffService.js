import api from "../api";

const base = "/admin/staff";
export const getTeam = () => api.get(base);
export const addStaff = (data) => api.post(base, data);
export const updateStaff = (id, data) => api.put(`${base}/${id}`, data);
export const setStaffEnabled = (id, isEnabled) => api.patch(`${base}/${id}/status`, { isEnabled });
export const inviteStaff = (id) => api.post(`${base}/${id}/invite`);
export const removeStaff = (id) => api.delete(`${base}/${id}`);
