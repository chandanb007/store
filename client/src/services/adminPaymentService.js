import api from "./api";

const base = "/admin/payments";
const slow = { timeout: 30000 }; // these wait for Razorpay
export const getSettings = () => api.get(`${base}/settings`);
export const saveSettings = (settings) => api.put(`${base}/settings`, settings, slow);
/** action: "retry" sends a failed refund again, "paid" records that it was paid another way. */
export const resolveRefund = (id, action) => api.post(`${base}/refunds/${id}/${action}`, {}, slow);
