import api from "../api";
const resourceBaseUrl = "checkout";

// Fresh cart, prices, stock and coupon checks, and the payment methods that work.
export const getCheckoutSummary = () => api.get(`/${resourceBaseUrl}`);

// { addressId, paymentMethod, expectedTotal }
export const placeOrder = (data) => api.post(`/${resourceBaseUrl}`, data);
