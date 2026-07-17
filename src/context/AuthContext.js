"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { loginUser, registerUser } from "@/lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const storedToken = localStorage.getItem("negarit_token");
    const storedUser = localStorage.getItem("negarit_user");
    if (storedToken && storedUser) {
      setToken(storedToken);
      setUser(JSON.parse(storedUser));
    }
    setIsLoading(false);
  }, []);

  function persistSession(data) {
    setToken(data.token);
    setUser(data.user);
    localStorage.setItem("negarit_token", data.token);
    localStorage.setItem("negarit_user", JSON.stringify(data.user));
  }

  async function login(email, password) {
    const data = await loginUser({ email, password });
    persistSession(data);
  }

  async function register(name, email, password) {
    const data = await registerUser({ name, email, password });
    persistSession(data);
  }

  function logout() {
    setToken(null);
    setUser(null);
    localStorage.removeItem("negarit_token");
    localStorage.removeItem("negarit_user");
  }

  return (
    <AuthContext.Provider
      value={{ user, token, isLoading, login, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
