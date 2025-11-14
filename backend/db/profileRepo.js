import { pool } from "./mysql.js";

export async function getProfilesByUser(userId) {
  const [rows] = await pool.execute(
    `SELECT id, user_id as userId, language, skill_level as skillLevel,
            learning_style as learningStyle, topic, created_at as createdAt, updated_at as updatedAt
       FROM user_profiles WHERE user_id = ? ORDER BY language`,
    [userId]
  );
  return rows;
}

export async function getProfileById(id) {
  const [rows] = await pool.execute(
    `SELECT id, user_id as userId, language, skill_level as skillLevel,
            learning_style as learningStyle, topic, created_at as createdAt, updated_at as updatedAt
       FROM user_profiles WHERE id = ?`,
    [id]
  );
  return rows[0] || null;
}

export async function createProfile(userId, { language, skillLevel, learningStyle, topic }) {
  await pool.execute(
    `INSERT INTO user_profiles (user_id, language, skill_level, learning_style, topic)
     VALUES (?, ?, ?, ?, ?)`,
    [userId, language, skillLevel || null, learningStyle || null, topic || null]
  );
  const [rows] = await pool.execute(
    `SELECT id, user_id as userId, language, skill_level as skillLevel,
            learning_style as learningStyle, topic, created_at as createdAt, updated_at as updatedAt
       FROM user_profiles WHERE user_id = ? AND language = ? ORDER BY id DESC LIMIT 1`,
    [userId, language]
  );
  return rows[0];
}

export async function updateProfile(id, { language, skillLevel, learningStyle, topic }) {
  const current = await getProfileById(id);
  if (!current) return null;
  const next = {
    language: language ?? current.language,
    skillLevel: skillLevel ?? current.skillLevel,
    learningStyle: learningStyle ?? current.learningStyle,
    topic: topic ?? current.topic,
  };
  await pool.execute(
    `UPDATE user_profiles SET language = ?, skill_level = ?, learning_style = ?, topic = ? WHERE id = ?`,
    [next.language, next.skillLevel || null, next.learningStyle || null, next.topic || null, id]
  );
  return await getProfileById(id);
}

