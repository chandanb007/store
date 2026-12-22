import api from "./api";

export const unsubscribe = (token) => api.post("/marketing/unsubscribe", { token });
export const getPreferences = () => api.get("/marketing/preferences");
export const savePreferences = (changes) => api.put("/marketing/preferences", changes);
