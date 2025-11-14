const BASE_URL = "http://localhost:5000";

export async function getConversations(token) {
  const res = await fetch(`${BASE_URL}/api/conversations`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to load conversations");
  return res.json();
}

export async function createConversation(token, { profileId, title }) {
  const res = await fetch(`${BASE_URL}/api/conversations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ profileId, title }),
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to create conversation");
  return res.json();
}

export async function getHistory(token, { conversationId, limit = 200 }) {
  const url = new URL(`${BASE_URL}/api/chat/history`);
  if (conversationId) url.searchParams.set("conversationId", String(conversationId));
  url.searchParams.set("limit", String(limit));
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to load history");
  return res.json();
}

export async function renameConversation(token, id, title) {
  const res = await fetch(`${BASE_URL}/api/conversations/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to rename conversation");
  return res.json();
}

export async function deleteConversationApi(token, id) {
  const res = await fetch(`${BASE_URL}/api/conversations/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error((await res.json()).error || "Failed to delete conversation");
  return res.json();
}
