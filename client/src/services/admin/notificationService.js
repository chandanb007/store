import api from "../api";

const base = "/admin/notifications";

export const getOverview = () => api.get(base);
export const saveProvider = (data) => api.put(`${base}/provider`, data);
export const testConnection = (data) => api.post(`${base}/provider/test`, data);
export const saveTemplate = (event, data) => api.put(`${base}/templates/${event}`, data);
export const resetTemplate = (event) => api.post(`${base}/templates/${event}/reset`);
export const previewTemplate = (event, template) => api.post(`${base}/templates/${event}/preview`, { template });
export const sendTest = (event, to) => api.post(`${base}/templates/${event}/test`, { to });

// Switch a whole channel on or off: { email: true } or { sms: false }.
export const saveChannels = (data) => api.put(`${base}/channels`, data);

export const saveSmsProvider = (data) => api.put(`${base}/sms/provider`, data);
export const testSmsProvider = (data) => api.post(`${base}/sms/provider/test`, data);
export const saveSmsTemplate = (event, data) => api.put(`${base}/sms/templates/${event}`, data);
export const resetSmsTemplate = (event) => api.post(`${base}/sms/templates/${event}/reset`);
export const sendTestSms = (event, to) => api.post(`${base}/sms/templates/${event}/test`, { to });
