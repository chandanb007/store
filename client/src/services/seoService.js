import api from "./api";

/** What search engines and link previews are told about a page of the store. */
export const describePage = (path) => api.get("/seo", { params: { path } });

export const getOverview = () => api.get("/admin/seo");
export const saveSettings = (settings) => api.put("/admin/seo", settings);
