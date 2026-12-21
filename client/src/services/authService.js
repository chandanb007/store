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

export const logout = () => {
  localStorage.removeItem("token");
};
