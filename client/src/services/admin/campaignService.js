import api from "../api";

const base = "/admin/campaigns";

export const listCampaigns = (page) => api.get(base, { params: { page } });
export const getCampaign = (id) => api.get(`${base}/${id}`);
export const getRecipients = (id, params) => api.get(`${base}/${id}/recipients`, { params });
export const saveCampaign = (id, data) => (id ? api.put(`${base}/${id}`, data) : api.post(base, data));
export const deleteCampaign = (id) => api.delete(`${base}/${id}`);
export const countAudience = (channel, audience) => api.post(`${base}/audience`, { channel, audience });
export const previewCampaign = (data) => api.post(`${base}/preview`, data);
export const testCampaign = (data) => api.post(`${base}/test`, data, { timeout: 45000 });
export const sendCampaign = (id, expected) => api.post(`${base}/${id}/send`, { expected }, { timeout: 60000 });
// action: "pause", "resume", "cancel" or "retry-failed"
export const changeCampaign = (id, action) => api.post(`${base}/${id}/${action}`);
