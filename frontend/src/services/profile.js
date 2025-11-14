const BASE_URL = "http://localhost:5000";

export async function getProfiles(token) {
  const res = await fetch(`${BASE_URL}/api/profile`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to load profiles");
  return res.json();
}

export async function createProfile(token, { language, skillLevel, learningStyle, topic }) {
  const res = await fetch(`${BASE_URL}/api/profile`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ language, skillLevel, learningStyle, topic }),
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to create profile");
  return res.json();
}

export async function updateProfile(token, id, patch) {
  const res = await fetch(`${BASE_URL}/api/profile/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to update profile");
  return res.json();
}

