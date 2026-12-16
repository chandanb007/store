import api from "../api";

export const getReviews = (filters = {}) =>
  api.get("/admin/reviews", {
    params: Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== "" && value != null)),
  });
export const setHidden = (id, isHidden) => api.patch(`/admin/reviews/${id}`, { isHidden });
