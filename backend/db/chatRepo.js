import { pool } from "./mysql.js";

export async function createConversation({ userId, profileId, title }) {
  await pool.execute(
    `INSERT INTO conversations (user_id, profile_id, title) VALUES (?, ?, ?)`,
    [userId, profileId || null, title || null]
  );
  const [rows] = await pool.execute(
    `SELECT id, user_id as userId, profile_id as profileId, title, created_at as createdAt, updated_at as updatedAt
       FROM conversations WHERE user_id = ? ORDER BY id DESC LIMIT 1`,
    [userId]
  );
  return rows[0];
}

export async function getConversationsByUser(userId) {
  const [rows] = await pool.execute(
    `SELECT id, user_id as userId, profile_id as profileId, title, created_at as createdAt, updated_at as updatedAt
       FROM conversations WHERE user_id = ? ORDER BY updated_at DESC, id DESC`,
    [userId]
  );
  return rows;
}

export async function updateConversationTitle(id, userId, title) {
  await pool.execute(
    `UPDATE conversations SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`,
    [title || null, id, userId]
  );
  const [rows] = await pool.execute(
    `SELECT id, user_id as userId, profile_id as profileId, title, created_at as createdAt, updated_at as updatedAt FROM conversations WHERE id = ? AND user_id = ?`,
    [id, userId]
  );
  return rows[0] || null;
}

export async function deleteConversation(id, userId) {
  // Optionally delete messages tied to this conversation for cleanliness
  await pool.execute(`DELETE FROM messages WHERE conversation_id = ? AND user_id = ?`, [id, userId]);
  const [res] = await pool.execute(`DELETE FROM conversations WHERE id = ? AND user_id = ?`, [id, userId]);
  return res.affectedRows > 0;
}

export async function addMessage({ userId, conversationId, profileId, sender, text, structured = null }) {
  const safeNumber = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const uid = userId != null ? safeNumber(userId) : null;
  const cid = conversationId != null ? safeNumber(conversationId) : null;
  const pid = profileId != null ? safeNumber(profileId) : null;
  const s = sender != null ? String(sender) : "bot";
  const t = text != null ? String(text) : "";
  try {
    await pool.execute(
      `INSERT INTO messages (user_id, conversation_id, profile_id, sender, text, structured) VALUES (?, ?, ?, ?, ?, ?)`,
      [uid, cid, pid, s, t, structured ? JSON.stringify(structured) : null]
    );
  } catch (err) {
    console.error("DB addMessage failed", { userId: uid, conversationId: cid, profileId: pid, sender: s, textStart: t.slice(0,80), message: err?.message, code: err?.code, errno: err?.errno });
    throw err;
  }
}

export async function getMessagesByUser(userId, { limit = 100 } = {}) {
  const lim = Math.max(1, Math.min(1000, Number(limit) || 100));
  const sql = `SELECT id, user_id as userId, conversation_id as conversationId, profile_id as profileId,
                      sender, text, structured, created_at as createdAt
               FROM messages WHERE user_id = ? ORDER BY id ASC LIMIT ${lim}`;
  const [rows] = await pool.execute(sql, [userId]);
  for (const r of rows) {
    try { if (r.structured && typeof r.structured === 'string') r.structured = JSON.parse(r.structured); } catch { r.structured = null; }
  }
  return rows;
}

export async function getMessagesByConversation(conversationId, { limit = 200 } = {}) {
  const lim = Math.max(1, Math.min(1000, Number(limit) || 200));
  const sql = `SELECT id, user_id as userId, conversation_id as conversationId, profile_id as profileId,
                      sender, text, structured, created_at as createdAt
               FROM messages WHERE conversation_id = ? ORDER BY id ASC LIMIT ${lim}`;
  const [rows] = await pool.execute(sql, [conversationId]);
  for (const r of rows) {
    try { if (r.structured && typeof r.structured === 'string') r.structured = JSON.parse(r.structured); } catch { r.structured = null; }
  }
  return rows;
}
