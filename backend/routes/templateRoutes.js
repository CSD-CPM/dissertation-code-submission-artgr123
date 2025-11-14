import express from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { findBestTemplate, interpolate, cleanTextBlocks } from "../db/templateRepo.js";
import { pool } from "../db/mysql.js";

const router = express.Router();

// List templates (basic view). In a future iteration we can add pagination and admin checks.
router.get("/", requireAuth, async (req, res) => {
  try {
    // Minimal list to avoid exposing large texts by default
    const [rows] = await req.app.locals?.dbPool?.execute?.(
      `SELECT id, name, intent, skill_level AS skillLevel, learning_style AS learningStyle, language, topic, priority, active, created_at AS createdAt, updated_at AS updatedAt FROM prompt_templates ORDER BY priority DESC, id DESC`
    ) || [null];
    if (rows) return res.json({ templates: rows });

    // Fallback without app.locals binding
    const { pool } = await import("../db/mysql.js");
    const [rows2] = await pool.execute(
      `SELECT id, name, intent, skill_level AS skillLevel, learning_style AS learningStyle, language, topic, priority, active, created_at AS createdAt, updated_at AS updatedAt FROM prompt_templates ORDER BY priority DESC, id DESC`
    );
    return res.json({ templates: rows2 });
  } catch (e) {
    return res.status(500).json({ error: "Failed to load templates." });
  }
});

// Preview best match and resolved prompts for given attributes
router.get("/match", requireAuth, async (req, res) => {
  try {
    const { skillLevel = "", learningStyle = "", language = "", topic = "", intent = "", message = "", recentTranscript = "", conversationSummary = "" } = req.query || {};
    const tpl = await findBestTemplate({ skillLevel, learningStyle, language, topic, intent });
    if (!tpl) return res.json({ template: null, preview: null });

    const systemLines = [tpl.systemText || "You are a helpful tutor."];
    let guidelines = [];
    if (tpl.guidelines) {
      try { guidelines = Array.isArray(tpl.guidelines) ? tpl.guidelines : JSON.parse(tpl.guidelines); } catch {}
    }
    for (const g of guidelines) systemLines.push(String(g));
    const system = systemLines.join("\n");
    const user = cleanTextBlocks(
      interpolate(
        tpl.userTemplate || "${message}",
        { skillLevel, learningStyle, language, topic, message, recentTranscript, conversationSummary },
        { defaults: { skillLevel: "unspecified", learningStyle: "unspecified", language: "unspecified", topic: "unspecified" } }
      )
    );
    const template = {
      id: tpl.id,
      name: tpl.name,
      intent: tpl.intent || null,
      skillLevel: tpl.skillLevel || null,
      learningStyle: tpl.learningStyle || null,
      language: tpl.language || null,
      topic: tpl.topic || null,
      priority: tpl.priority,
    };
    return res.json({ template, preview: { system, user } });
  } catch (e) {
    return res.status(500).json({ error: "Failed to preview template." });
  }
});

export default router;

// Get full template details
router.get("/:id", requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.execute(
      `SELECT id, name, intent, skill_level AS skillLevel, learning_style AS learningStyle, language, topic, priority, active,
              system_text AS systemText, user_template AS userTemplate, guidelines, created_at AS createdAt, updated_at AS updatedAt
         FROM prompt_templates WHERE id = ?`,
      [id]
    );
    const row = rows[0];
    if (!row) return res.status(404).json({ error: "Not found" });
    try { row.guidelines = row.guidelines && !Array.isArray(row.guidelines) ? JSON.parse(row.guidelines) : row.guidelines; } catch {}
    return res.json({ template: row });
  } catch (e) {
    return res.status(500).json({ error: "Failed to load template." });
  }
});

// Per-template preview with provided attributes
router.get("/:id/preview", requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { skillLevel = "", learningStyle = "", language = "", topic = "", message = "", recentTranscript = "", conversationSummary = "" } = req.query || {};
    const [rows] = await pool.execute(
      `SELECT id, name, intent, skill_level AS skillLevel, learning_style AS learningStyle, language, topic, priority, active,
              system_text AS systemText, user_template AS userTemplate, guidelines
         FROM prompt_templates WHERE id = ? AND active = 1`,
      [id]
    );
    const tpl = rows[0];
    if (!tpl) return res.status(404).json({ error: "Not found" });
    let guidelines = [];
    if (tpl.guidelines) {
      try { guidelines = Array.isArray(tpl.guidelines) ? tpl.guidelines : JSON.parse(tpl.guidelines); } catch {}
    }
    const system = [tpl.systemText || "You are a helpful tutor.", ...guidelines.map(String)].join("\n");
    const user = interpolate(tpl.userTemplate || "${message}", { skillLevel, learningStyle, language, topic, message, recentTranscript, conversationSummary });
    return res.json({ template: { id: tpl.id, name: tpl.name }, preview: { system, user } });
  } catch (e) {
    return res.status(500).json({ error: "Failed to preview template." });
  }
});
