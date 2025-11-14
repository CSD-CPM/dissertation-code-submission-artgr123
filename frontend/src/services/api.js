export const sendMessage = async (token, data, { signal } = {}) => {
  const response = await fetch("http://localhost:5000/api/tutor", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
    signal,
  });
  let json;
  try { json = await response.json(); } catch { json = null; }
  if (!response.ok) {
    const msg = (json && (json.error || json.message)) || `Request failed (${response.status})`;
    const err = new Error(msg);
    err.status = response.status;
    err.body = json;
    throw err;
  }
  return json;
};
