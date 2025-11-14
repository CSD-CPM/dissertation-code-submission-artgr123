import React, { useState } from "react";
import "./ProfileForm.css";
import logo from "../assets/university_logo.png";

export default function ProfileForm({ onSubmit }) {
  const [form, setForm] = useState({
    skillLevel: "",
    topic: "",
    language: "",
    learningStyle: "",
  });

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(form);
  };

  return (
    <div className="profile-page">
      <div className="profile-form">
        <img src={logo} alt="University of York Europe Campus CITY College" className="profile-logo" />
        <h2>Set Up Your Learning Profile</h2>
        <p className="subtitle">Personalize your tutoring experience</p>
        <form onSubmit={handleSubmit}>
          <input name="skillLevel" placeholder="Skill Level" onChange={handleChange} required />
          <input name="language" placeholder="Programming Language" onChange={handleChange} required />
          <input name="topic" placeholder="Topic (e.g. loops, arrays)" onChange={handleChange} required />
          <input name="learningStyle" placeholder="Learning Style (visual, hands-on...)" onChange={handleChange} required />
          <button type="submit">Start Learning</button>
        </form>
      </div>
    </div>
  );
}
