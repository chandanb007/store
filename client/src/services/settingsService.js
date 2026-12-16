import api from "./api";

export const getTheme = () => api.get("/settings/theme");
export const saveTheme = (theme) => api.put("/settings/theme", theme);
export const resetTheme = () => api.delete("/settings/theme");
