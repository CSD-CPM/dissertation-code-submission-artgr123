import React, { useEffect, useState } from "react";
import "./AuthForm.css";
import logo from "../assets/university_logo.png";

export default function AuthForm({ onLogin, onRegister, startMode = "login" }) {
  const [isLogin, setIsLogin] = useState(startMode === "login");
  const [form, setForm] = useState({
    email: "",
    password: "",
    skillLevel: "",
    language: "",
    topic: "",
    learningStyle: "",
  });
  useEffect(() => {
    setIsLogin(startMode === "login");
  }, [startMode]);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isLogin) onLogin(form.email, form.password);
    else onRegister(form);
  };

  return (
    <div className="profile-page">
      <div className="auth-card">
        <img src={logo} alt="University of York Europe Campus CITY College" className="auth-logo" />
        <h2>{isLogin ? "Welcome Back" : "Set Up Your Learning Profile"}</h2>
        <p className="subtitle">
          {isLogin ? "Log in to continue your learning journey" : "Personalize your tutoring experience"}
        </p>

        <form onSubmit={handleSubmit}>
          <input
            type="email"
            name="email"
            placeholder="Email Address"
            required
            onChange={handleChange}
          />

          {isLogin && (
            <input
              type="password"
              name="password"
              placeholder="Password"
              required
              onChange={handleChange}
            />
          )}

          {!isLogin && (
            <>
              <input
                type="password"
                name="password"
                placeholder="Password"
                required
                onChange={handleChange}
              />
              <input name="skillLevel" placeholder="Skill Level" onChange={handleChange} required />
              <input name="language" placeholder="Programming Language" onChange={handleChange} required />
              <input name="topic" placeholder="Topic (e.g. loops, arrays)" onChange={handleChange} required />
              <input name="learningStyle" placeholder="Learning Style (visual, hands-on...)" onChange={handleChange} required />
            </>
          )}

          <button type="submit">{isLogin ? "Login" : "Start Learning"}</button>
        </form>

        <p className="toggle">
          {isLogin ? (
            <>
              New here?{" "}
              <span onClick={() => setIsLogin(false)}>Create a profile</span>
            </>
          ) : (
            <>
              Already have a profile?{" "}
              <span onClick={() => setIsLogin(true)}>Login</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
