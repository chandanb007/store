import api from "../api";

export const getPublicProducts = (filters) => {
   const queryString = new URLSearchParams(filters).toString(); 
  return api.get(`/product?${queryString}`);
};

// `key` is a slug or an id.
export const getPublicProduct = (key) => api.get(`/product/${encodeURIComponent(key)}`);
