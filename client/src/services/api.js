import axios from "axios";

const TOKEN_KEY = "findit.auth.token";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  headers: { "Content-Type": "application/json" },
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = window.localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      window.localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new Event("findit:unauthorized"));
    }
    return Promise.reject(error);
  },
);

export function getStoredToken() {
  return window.localStorage.getItem(TOKEN_KEY);
}

export function storeToken(token) {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken() {
  window.localStorage.removeItem(TOKEN_KEY);
}

export function getErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  const response = error.response;
  const serverMessage = response?.data?.message;
  switch (response?.status) {
    case 400:
      return serverMessage || "Please review the information and try again.";
    case 401:
      return serverMessage || "Your session has expired. Sign in again.";
    case 403:
      return serverMessage || "You do not have permission to do that.";
    case 404:
      return serverMessage || "This information could not be found.";
    case 409:
      return serverMessage || "This action conflicts with a recent change. Refresh and try again.";
    case 429:
      return serverMessage || "You’re doing that too often. Please wait a moment.";
    case 500:
      return serverMessage || "The server could not complete the request.";
    default:
      if (error.code === "ECONNABORTED" || !response) {
        return "We couldn’t reach FindIt. Check your connection and try again.";
      }
      return serverMessage || fallback;
  }
}

export { TOKEN_KEY };
