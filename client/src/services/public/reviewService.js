import api from "../api";
const base = (productId) => `/reviews/product/${productId}`;

export const getReviews = (productId, page = 1) => api.get(base(productId), { params: { page } });
// The signed-in shopper's own review, and whether they may write one.
export const getMyReview = (productId) => api.get(`${base(productId)}/mine`);
export const saveMyReview = (productId, review) => api.put(`${base(productId)}/mine`, review);
export const deleteMyReview = (productId) => api.delete(`${base(productId)}/mine`);
export const getRecentReviews = () => api.get("/reviews/recent");
