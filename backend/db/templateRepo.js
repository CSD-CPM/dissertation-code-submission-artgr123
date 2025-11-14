import { pool } from "./mysql.js";

// Find the best matching active template using wildcard logic and specificity score.
export async function findBestTemplate({ skillLevel, learningStyle, language, topic, intent }) {
  const sql = `
    SELECT id, name, skill_level AS skillLevel, learning_style AS learningStyle,
           language, topic, intent, system_text AS systemText,
           user_template AS userTemplate, guidelines, priority,
           ((intent IS NOT NULL) +
            (skill_level IS NOT NULL) +
            (learning_style IS NOT NULL) +
            (language IS NOT NULL) +
            (topic IS NOT NULL)) AS spec
      FROM prompt_templates
     WHERE active = 1
       AND ( (? IS NULL) OR (intent IS NULL) OR (intent = ?) )
       AND ( (? IS NULL) OR (skill_level IS NULL) OR (skill_level = ?) )
       AND ( (? IS NULL) OR (learning_style IS NULL) OR (learning_style = ?) )
       AND ( (? IS NULL) OR (language IS NULL) OR (language = ?) )
       AND ( (? IS NULL) OR (topic IS NULL) OR (topic = ?) )
     ORDER BY spec DESC, priority DESC, id DESC
     LIMIT 1`;

  const params = [
    intent || null, intent || null,
    skillLevel || null, skillLevel || null,
    learningStyle || null, learningStyle || null,
    language || null, language || null,
    topic || null, topic || null,
  ];
  const [rows] = await pool.execute(sql, params);
  const row = rows[0] || null;
  if (!row) return null;
  // Parse guidelines JSON safely
  let guidelines = [];
  if (row.guidelines) {
    try { guidelines = Array.isArray(row.guidelines) ? row.guidelines : JSON.parse(row.guidelines); }
    catch { guidelines = []; }
  }
  return { ...row, guidelines };
}

// Simple ${var} interpolation
export function interpolate(template, vars, { defaults = {} } = {}) {
  if (!template) return "";
  return String(template).replace(/\$\{(\w+)\}/g, (_, key) => {
    const v = vars[key];
    if (v === undefined || v === null || v === "") {
      if (Object.prototype.hasOwnProperty.call(defaults, key)) return String(defaults[key] ?? "");
      return "";
    }
    return String(v);
  });
}

export function cleanTextBlocks(text) {
  if (!text) return "";
  // Collapse 3+ newlines to 2, trim trailing whitespace on lines
  let out = String(text)
    .split("\n")
    .map((l) => l.replace(/\s+$/g, ""))
    .join("\n");
  out = out.replace(/\n{3,}/g, "\n\n");
  return out.trim();
}
