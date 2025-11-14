const BASE_URL = "http://localhost:5000";

export const login = async ({ email, password }) => {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error((await res.json()).error || "Login failed");
  return res.json();
};

export const register = async ({ email, password, skillLevel, language, topic, learningStyle }) => {
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, skillLevel, language, topic, learningStyle }),
  });
  if (!res.ok) throw new Error((await res.json()).error || "Registration failed");
  return res.json();
};

