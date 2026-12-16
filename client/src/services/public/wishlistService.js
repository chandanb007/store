import api from "../api";
const resourceBaseUrl = "wishlist";

// Each call returns the whole list, newest first, with current price and stock.
export const getWishlist = () => api.get(`/${resourceBaseUrl}`);
export const addToWishlist = (variantIds) => api.post(`/${resourceBaseUrl}`, { variantIds });
export const removeFromWishlist = (variantId) => api.delete(`/${resourceBaseUrl}/${variantId}`);

// For signed-out shoppers: their list is kept in the browser.
export const getWishlistDetails = (variantIds) =>
  api.get(`/${resourceBaseUrl}/details`, { params: { variantIds: variantIds.join(",") } });
