import api from "../api";

// Paying your own order online. The server asks Razorpay, so allow it extra time.
const slow = { timeout: 30000 };
const url = (orderNumber, step = "") => `/payments/${encodeURIComponent(orderNumber)}${step}`;
export const getStatus = (orderNumber) => api.get(url(orderNumber), slow);
export const start = (orderNumber) => api.post(url(orderNumber, "/start"), {}, slow);
export const confirm = (orderNumber, data) => api.post(url(orderNumber, "/confirm"), data, slow);
