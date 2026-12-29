import { useCallback, useEffect, useMemo, useState } from "react";
import { api, clearStoredToken, getStoredToken, storeToken } from "../services/api";
import { AuthContext } from "./authState";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(getStoredToken()));

  const clearSession = useCallback(() => {
    clearStoredToken();
    setUser(null);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const handleUnauthorized = () => {
      if (active) {
        setUser(null);
        setIsLoading(false);
      }
    };
    window.addEventListener("findit:unauthorized", handleUnauthorized);

    const token = getStoredToken();
    if (token) {
      api
        .get("/auth/me")
        .then(({ data }) => {
          if (active) {
            setUser(data.user);
          }
        })
        .catch(() => {
          if (active) {
            clearSession();
          }
        })
        .finally(() => {
          if (active) {
            setIsLoading(false);
          }
        });
    }

    return () => {
      active = false;
      window.removeEventListener("findit:unauthorized", handleUnauthorized);
    };
  }, [clearSession]);

  const login = useCallback(async (credentials) => {
    const { data } = await api.post("/auth/login", credentials);
    storeToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (details) => {
    const { data } = await api.post("/auth/register", details);
    storeToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const value = useMemo(
    () => ({ user, isLoading, login, register, logout }),
    [user, isLoading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
