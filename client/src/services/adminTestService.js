import api from "./api";

const base = "/admin/tests";
/** Whether the server runs in developer mode, so the page should be offered. */
export const getEnabled = () => api.get(`${base}/enabled`);
export const getTests = () => api.get(base);
/** files: which to run. Leave out for all. */
export const run = (files) => api.post(`${base}/run`, files ? { files } : {});
export const stop = () => api.post(`${base}/stop`, {});
