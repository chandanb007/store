import api from "./api";

// Photos can take longer than the usual 10 seconds on a slow connection.
const upload = (onProgress) => ({
  headers: { "Content-Type": "multipart/form-data" },
  timeout: 5 * 60 * 1000,
  onUploadProgress: ({ loaded, total }) => onProgress?.(total ? Math.round((loaded / total) * 100) : 0),
});

export const addProduct = (data, onProgress) => api.post("/admin/product", data, upload(onProgress));
export const updateProduct = (id, data, onProgress) => api.post(`/admin/product/${id}`, data, upload(onProgress));
export const getProducts = (filters) => api.get(`/admin/product?${new URLSearchParams(filters)}`);
export const getProduct = (id) => api.get(`/admin/product/${id}`);
export const getOptionNames = () => api.get("/admin/product/options");
export const quickUpdate = (id, changes) => api.post(`/admin/product/${id}/quick`, changes);
export const bulkUpdate = (ids, action) => api.post("/admin/product/bulk", { ids, action });
export const deleteProduct = (id) => api.delete(`/admin/product/${id}`);
export const restoreProduct = (id) => api.put(`/admin/product/${id}/restore`);

// Bulk import. The sheet goes as an upload, as it can be larger than other requests.
const sheetData = (sheet) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(sheet)) data.append(name, JSON.stringify(value));
  return data;
};
export const checkImport = (sheet) => api.post("/admin/product/import/check", sheetData(sheet), { ...upload(), timeout: 60 * 1000 });
export const runImport = (sheet) => api.post("/admin/product/import", sheetData(sheet), upload());
export const addPhotos = (photos) => {
  const data = new FormData();
  photos.forEach(({ productId, file }) => data.append(`photos_${productId}`, file, file.name));
  return api.post("/admin/product/import/photos", data, upload());
};
