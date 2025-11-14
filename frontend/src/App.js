import React, { useEffect, useState } from "react";
import LandingPage from "./components/LandingPage";
import AuthForm from "./components/AuthForm";
import ChatWindow from "./components/ChatWindow";
import ErrorBoundary from "./components/ErrorBoundary";
import "./App.css";
import { login as apiLogin, register as apiRegister } from "./services/auth";

function App() {
  const [screen, setScreen] = useState("landing"); // landing | auth | chat
  const [profile, setProfile] = useState(null);
  const [token, setToken] = useState(null);
  const [authMode, setAuthMode] = useState("login"); // login | signup

  const handleLogin = async (email, password) => {
    const { token, user } = await apiLogin({ email, password });
    setToken(token);
    setProfile(user);
    setScreen("chat");
    localStorage.setItem("auth", JSON.stringify({ token, user }));
  };

  const handleRegister = async (form) => {
    const { email, password, skillLevel, language, topic, learningStyle } = form;
    const { token, user } = await apiRegister({ email, password, skillLevel, language, topic, learningStyle });
    setToken(token);
    setProfile(user);
    setScreen("chat");
    localStorage.setItem("auth", JSON.stringify({ token, user }));
  };

  useEffect(() => {
    const saved = localStorage.getItem("auth");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed?.token && parsed?.user) {
          setToken(parsed.token);
          setProfile(parsed.user);
          setScreen("chat");
        }
      } catch {}
    }
  }, []);

  const handleLogout = () => {
    setToken(null);
    setProfile(null);
    setScreen("landing");
    localStorage.removeItem("auth");
  };

  if (screen === "landing") {
    return (
      <LandingPage
        onLoginClick={() => {
          setAuthMode("login");
          setScreen("auth");
        }}
        onSignupClick={() => {
          setAuthMode("signup");
          setScreen("auth");
        }}
      />
    );
  }

  if (screen === "auth") {
    return (
      <AuthForm
        onLogin={handleLogin}
        onRegister={handleRegister}
        startMode={authMode}
      />
    );
  }

  if (screen === "chat") {
    return (
      <ErrorBoundary onLogout={handleLogout} onReset={() => {
        // Clear transient chat UI state if needed, then reload
        window.location.reload();
      }}>
        <ChatWindow profile={profile} token={token} onLogout={handleLogout} />
      </ErrorBoundary>
    );
  }

  return null;
}

export default App;
