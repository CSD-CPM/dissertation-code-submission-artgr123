import React from "react";
import "./LandingPage.css";
import logo from "../assets/university_logo.png";

export default function LandingPage({ onLoginClick, onSignupClick }) {
  return (
    <div className="landing-page">
      <div className="landing-card">
        <img src={logo} alt="University of York Europe Campus CITY College" className="landing-logo" />
        <h1 className="app-title">Intelligent Programming Tutor</h1>
        <p className="tagline">
          Learn programming at your own pace — guided by an AI tutor that adapts to your level,
          learning style, and goals.
        </p>

        <div className="landing-buttons">
          <button className="login-btn" onClick={onLoginClick}>Log In</button>
          <button className="signup-btn" onClick={onSignupClick}>Get Started</button>
        </div>

        <p className="footer-note">
          Developed as part of MSc Dissertation Project by Art Grubi — University of York Europe Campus / CITY College
        </p>
      </div>
    </div>
  );
}
