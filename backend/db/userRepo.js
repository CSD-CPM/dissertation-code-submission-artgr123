import { pool } from "./mysql.js";

export async function getUserByEmail(email) {
  const [rows] = await pool.execute(
    `SELECT id, uuid, email, password_hash as passwordHash,
            skill_level as skillLevel, language, topic,
            learning_style as learningStyle, created_at as createdAt
       FROM users WHERE email = ?`,
    [email]
  );
  return rows[0] || null;
}

export async function getUserById(id) {
  const [rows] = await pool.execute(
    `SELECT id, uuid, email, password_hash as passwordHash,
            skill_level as skillLevel, language, topic,
            learning_style as learningStyle, created_at as createdAt
       FROM users WHERE id = ?`,
    [id]
  );
  return rows[0] || null;
}

export async function getUserByUuid(uuid) {
  const [rows] = await pool.execute(
    `SELECT id, uuid, email, password_hash as passwordHash,
            skill_level as skillLevel, language, topic,
            learning_style as learningStyle, created_at as createdAt
       FROM users WHERE uuid = ?`,
    [uuid]
  );
  return rows[0] || null;
}

export async function createUser({ email, passwordHash, profile, uuid }) {
  const { skillLevel, language, topic, learningStyle } = profile || {};
  await pool.execute(
    `INSERT INTO users (uuid, email, password_hash, skill_level, language, topic, learning_style)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uuid, email, passwordHash, skillLevel || null, language || null, topic || null, learningStyle || null]
  );
  const created = await getUserByEmail(email);
  return created;
}

export function toSafeUser(row) {
  if (!row) return null;
  return {
    id: row.id, // internal numeric id
    uuid: row.uuid, // external identifier
    email: row.email,
    profile: {
      skillLevel: row.skillLevel || null,
      language: row.language || null,
      topic: row.topic || null,
      learningStyle: row.learningStyle || null,
    },
    createdAt: row.createdAt,
  };
}
