import api from "../api";

// range: today | 7d | 30d | 90d | month | 12m
export const getOverview = (range) => api.get(`/admin/dashboard?range=${encodeURIComponent(range)}`);
export const getGoal = () => api.get("/admin/dashboard/goal");
export const saveGoal = (monthlyTarget) => api.put("/admin/dashboard/goal", { monthlyTarget });
