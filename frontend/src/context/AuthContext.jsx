import { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:9090";
const TOKEN_STORAGE_KEY = "boardly_token";
const AUTH_CHANNEL_NAME = "boardly_auth_channel";

const api = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

const AuthContext = createContext();

const readStoredToken = () => {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
};

const writeStoredToken = (nextToken) => {
  try {
    if (nextToken) {
      localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(readStoredToken);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(readStoredToken()));
  const tokenRef = useRef(token);
  const channelRef = useRef(null);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const postAuthBroadcast = useCallback((message) => {
    try {
      channelRef.current?.postMessage(message);
    } catch {
      // Ignore BroadcastChannel errors in restricted contexts.
    }
  }, []);

  const clearSessionState = useCallback(() => {
    delete api.defaults.headers.common["Authorization"];
    writeStoredToken(null);
    setToken(null);
    setUser(null);
    setLoading(false);
  }, []);

  const logout = useCallback(() => {
    clearSessionState();
    postAuthBroadcast({ type: "AUTH_LOGOUT" });
  }, [clearSessionState, postAuthBroadcast]);

  useEffect(() => {
    if (!token) {
      delete api.defaults.headers.common["Authorization"];
      return undefined;
    }

    api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    writeStoredToken(token);

    const controller = new AbortController();
    let active = true;

    const verifySession = async () => {
      try {
        const response = await api.get("/api/users/me", {
          signal: controller.signal,
        });
        if (!active) return;
        if (response.data?.success) {
          setUser(response.data.user);
        } else {
          clearSessionState();
        }
      } catch (err) {
        if (!active || axios.isCancel(err) || err.name === "CanceledError") return;
        clearSessionState();
      } finally {
        if (active) setLoading(false);
      }
    };

    verifySession();

    return () => {
      active = false;
      controller.abort();
    };
  }, [token, clearSessionState]);

  useEffect(() => {
    const applyRemoteToken = (nextToken) => {
      if (nextToken === tokenRef.current) return;
      if (!nextToken) {
        clearSessionState();
        return;
      }
      setLoading(true);
      setToken(nextToken);
    };

    const handleStorageChange = (event) => {
      if (event.storageArea !== window.localStorage) return;
      if (event.key !== TOKEN_STORAGE_KEY && event.key !== null) return;
      const nextToken = event.key === null ? null : event.newValue || null;
      applyRemoteToken(nextToken);
    };

    window.addEventListener("storage", handleStorageChange);

    let channel = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
        channelRef.current = channel;
        channel.onmessage = (event) => {
          const payload = event.data;
          if (!payload || typeof payload !== "object") return;
          if (payload.type === "AUTH_LOGOUT") {
            applyRemoteToken(null);
          } else if (payload.type === "AUTH_LOGIN" && typeof payload.token === "string") {
            applyRemoteToken(payload.token);
          }
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      if (channel) {
        channel.onmessage = null;
        channel.close();
      }
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
    };
  }, [clearSessionState]);

  const register = async (userData) => {
    try {
      const response = await api.post("/api/users/register", userData);
      if (response.data?.success) {
        const nextToken = response.data.token;
        writeStoredToken(nextToken);
        setToken(nextToken);
        setUser(response.data.user);
        setLoading(false);
        postAuthBroadcast({ type: "AUTH_LOGIN", token: nextToken });
        return { success: true, message: response.data.message };
      }
      return {
        success: false,
        message: response.data?.message || "Registration failed.",
      };
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.message ||
        "Connection to backend failed. Please ensure the server is running.";
      return { success: false, message };
    }
  };

  const login = async (credentials) => {
    try {
      const response = await api.post("/api/users/login", credentials);
      if (response.data?.success) {
        const nextToken = response.data.token;
        writeStoredToken(nextToken);
        setToken(nextToken);
        setUser(response.data.user);
        setLoading(false);
        postAuthBroadcast({ type: "AUTH_LOGIN", token: nextToken });
        return { success: true, message: response.data.message };
      }
      return {
        success: false,
        message: response.data?.message || "Login failed.",
      };
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.message ||
        "Login failed. Please check your credentials.";
      return { success: false, message };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        register,
        login,
        logout,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export default AuthContext;
