import React, { createContext, useContext, useState, useEffect } from "react";
import axios from "axios";

// Default API base URL from backend port 9090
const API_URL = "http://localhost:9090";

const api = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem("boardly_token"));
  const [loading, setLoading] = useState(true);

  // Set Authorization header whenever token changes
  useEffect(() => {
    if (token) {
      api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
      localStorage.setItem("boardly_token", token);
      fetchCurrentUser();
    } else {
      delete api.defaults.headers.common["Authorization"];
      localStorage.removeItem("boardly_token");
      setUser(null);
      setLoading(false);
    }
  }, [token]);

  // Fetch authenticated user profile
  const fetchCurrentUser = async () => {
    try {
      const response = await api.get("/api/users/me");
      if (response.data?.success) {
        setUser(response.data.user);
      }
    } catch (error) {
      console.warn("Session expired or invalid token:", error.message);
      logout();
    } finally {
      setLoading(false);
    }
  };

  // Register user
  const register = async (userData) => {
    try {
      const response = await api.post("/api/users/register", userData);
      if (response.data?.success) {
        setToken(response.data.token);
        setUser(response.data.user);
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

  // Login user
  const login = async (credentials) => {
    try {
      const response = await api.post("/api/users/login", credentials);
      if (response.data?.success) {
        setToken(response.data.token);
        setUser(response.data.user);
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

  // Logout
  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem("boardly_token");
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
