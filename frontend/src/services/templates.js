const BASE_URL = "http://localhost:5000";

export async function listTemplates(token) {
  const res = await fetch(`${BASE_URL}/api/templates`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to load templates");
  return res.json();
}

export async function getTemplate(token, id) {
  const res = await fetch(`${BASE_URL}/api/templates/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to load template");
  return res.json();
}

export async function previewTemplateById(token, id, { skillLevel = "", learningStyle = "", language = "", topic = "", message = "" } = {}) {
  const params = new URLSearchParams();
  if (skillLevel) params.set("skillLevel", skillLevel);
  if (learningStyle) params.set("learningStyle", learningStyle);
  if (language) params.set("language", language);
  if (topic) params.set("topic", topic);
  if (message) params.set("message", message);
  const res = await fetch(`${BASE_URL}/api/templates/${id}/preview?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to preview template");
  return res.json();
}

