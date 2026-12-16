import axios from "axios";

const api = axios.create({
  // VITE_API_URL is the server's address without /api, e.g. https://api.example.com/
  baseURL: `${(import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "")}/api`,
  timeout: 10000,
  headers: {
    "Content-Type": "application/json",
  },
});
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});
api.interceptors.response.use(
  (response) => response,

  (error) => {
    // A wrong password on the login form also returns 401: let the form show
    // the message instead of reloading the page.
    const isLoginRequest = error.config?.url === "/auth";
    if (error.response?.status === 401 && !isLoginRequest) {
      // Session expired: clear the saved user too, so the app shows the
      // login form instead of acting logged in without a token.
      localStorage.removeItem("token");
      localStorage.removeItem("ht_current_user");
      // After signing in again, go back to the page they were on.
      const { pathname, search } = window.location;
      window.location.href = pathname === "/account"
        ? "/account"
        : `/account?next=${encodeURIComponent(pathname + search)}`;
    }

    return Promise.reject(error);
  },
);

export default api;
