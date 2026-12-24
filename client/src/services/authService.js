import api from "./api";

export const login = (email,password) => {
    return api.post("/auth", { email: email, password: password });
};

export const register = (user) => {
  return api.post("/auth/register", user);
};

// The signed-in user, as the server knows them.
export const getMe = () => {
  return api.get("/auth/me");
};

export const updateMe = (changes) => {
  return api.patch("/auth/me", changes);
};

export const changePassword = (currentPassword, newPassword) =>
  api.post("/auth/password", { currentPassword, newPassword });

export const forgotPassword = (email) => api.post("/auth/forgot-password", { email });
export const resetPassword = (token, password) => api.post("/auth/reset-password", { token, password });

export const logout = () => {
  localStorage.removeItem("token");
};

export const uploadMyPhoto = (file) => {
  const form = new FormData();
  form.append("image", file, "photo");
  return api.post("/auth/me/photo", form, { headers: { "Content-Type": "multipart/form-data" }, timeout: 120000 });
};
export const removeMyPhoto = () => api.delete("/auth/me/photo");
