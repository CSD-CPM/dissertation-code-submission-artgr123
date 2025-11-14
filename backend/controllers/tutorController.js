import OpenAI from "openai";
import { generatePrompt, generateStructuredPrompt, tutorJsonSchema, choosePromptFromDb } from "../utils/promptTemplates.js";
import { normalizeStructuredResponse } from "../utils/responseUtils.js";
import { addMessage, createConversation, getMessagesByConversation, updateConversationTitle } from "../db/chatRepo.js";
import { getProfileById } from "../db/profileRepo.js";
import { callTutorStructured, callLLMText } from "../utils/llm.js";
import dotenv from "dotenv";
dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export const getTutorResponse = async (req, res) => {
  try {
    const { message, studentCode } = req.body || {};
    const provider = (req.body?.provider || process.env.LLM_PROVIDER || "openai").toLowerCase();

    // Select profile / conversation
    let { profileId, conversationId, skillLevel, topic, language, learningStyle } = req.body || {};
    let profile = null;
    if (profileId) {
      profile = await getProfileById(Number(profileId));
      if (!profile || profile.userId !== req.user.id) return res.status(404).json({ error: "Profile not found" });
      // Fill from profile if not provided in body
      skillLevel = skillLevel ?? profile.skillLevel;
      topic = topic ?? profile.topic;
      language = language ?? profile.language;
      learningStyle = learningStyle ?? profile.learningStyle;
    } else {
      // fallback to single-profile fields on user (legacy)
      const userProfile = req.user?.profile || {};
      skillLevel = skillLevel ?? userProfile.skillLevel;
      topic = topic ?? userProfile.topic;
      language = language ?? userProfile.language;
      learningStyle = learningStyle ?? userProfile.learningStyle;
    }

    // Only message is strictly required; other fields are optional
    if (!message) {
      return res.status(400).json({ error: "Missing required fields: message" });
    }

    // Ensure conversation exists if conversationId not provided
    if (!conversationId) {
      const conv = await createConversation({ userId: req.user.id, profileId: profile?.id || null, title: null });
      conversationId = conv.id;
    }

    // Save user message first so it's included in recent transcript
    await addMessage({ userId: req.user.id, conversationId, profileId: profile?.id || null, sender: "user", text: message, structured: null });

    // Build short recent transcript for context (latest ~10 turns)
    let recentTranscript = "";
    let exerciseContext = null;
    try {
      const msgs = await getMessagesByConversation(conversationId, { limit: 20 });
      const last = msgs.slice(-10);
      recentTranscript = last
        .map((m) => `${m.sender}: ${m.text}`)
        .join("\n");
      // Capture latest exercise/tests context from bot messages for grading
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i];
        if (m.sender === 'bot' && m.structured && (m.structured.exercise || m.structured.tests)) {
          exerciseContext = {
            exercise: m.structured.exercise || null,
            tests: m.structured.tests || null,
            conceptTags: m.structured.conceptTags || null,
          };
          break;
        }
      }
    } catch {}

    let intentPreference = (req.body?.intent || "").trim();
    // Lightweight topic detection to reduce drift when user pivots topics
    const detectTopic = (txt) => {
      try {
        const t = String(txt || '').toLowerCase();
        if (/\bif\b|\belse\b|\bconditional|ternary|\bbranch(ing)?\b/.test(t)) return 'conditionals';
        if (/\bloop(s)?\b|for\s*\(|while\s*\(|do-?while/.test(t)) return 'loops';
        if (/\blogical operator(s)?\b|\&\&|\|\||\!\b/.test(t)) return 'logical operators';
        return '';
      } catch { return ''; }
    };
    const topicPivot = detectTopic(message);
    if (topicPivot) topic = topicPivot;

    // Only enter grading when explicitly asked by the user
    const detectGradingIntent = (txt) => {
      try {
        const t = String(txt || '').toLowerCase();
        return /(\bgrade\b|\bscore\b|\bmark\b|\bassess\b|\bevaluate\b|\breview\b)/.test(t);
      } catch { return false; }
    };
    if (!intentPreference && detectGradingIntent(message)) intentPreference = 'grade';

    // Detect capability-style queries and avoid using transcript to prevent drift
    const capabilitiesMode = /\b(what can i ask( you)?( about)?|what can you do|what topics|capabilities|how can you help)\b/i.test(String(message || ''));

    // Choose prompt from DB templates (fallbacks inside)
    let { system, user, template } = await choosePromptFromDb({
      skillLevel,
      topic,
      language,
      learningStyle,
      message,
      recentTranscript: capabilitiesMode ? '' : recentTranscript,
      conversationSummary: "",
      intentPreference,
      capabilitiesMode,
    });

    // If grading, append grading-specific context to the user prompt
    if (intentPreference === 'grade') {
      const ctxParts = [];
      if (exerciseContext?.exercise?.prompt) {
        ctxParts.push(`Exercise prompt: ${exerciseContext.exercise.prompt}`);
        if (exerciseContext.exercise.difficulty) ctxParts.push(`Difficulty: ${exerciseContext.exercise.difficulty}`);
      }
      if (exerciseContext?.tests && Array.isArray(exerciseContext.tests)) {
        try { ctxParts.push(`Tests (JSON): ${JSON.stringify(exerciseContext.tests).slice(0, 4000)}`); } catch {}
      }
      if (language) ctxParts.push(`Language: ${language}`);
      if (studentCode) ctxParts.push(`StudentCode:\n${studentCode}`);
      user = `${user}\n\nGrading request:\n${ctxParts.join("\n")}`.slice(0, 12000);
    }

    // If user provided code but did not ask for grading, attach code as context (non-grading)
    if (studentCode && intentPreference !== 'grade') {
      const ctxParts = [];
      if (language) ctxParts.push(`Language: ${language}`);
      ctxParts.push(`Code:\n${studentCode}`);
      user = `${user}\n\nCode context:\n${ctxParts.join("\n")}`.slice(0, 12000);
    }

    let structured = await callTutorStructured({ provider, system, user, schema: tutorJsonSchema });

    // If provider explicitly requested and failed, do NOT fallback to another provider.
    // Return a clear error so the client can notify the user.
    if (!structured) {
      const softFallback = String(process.env.LLM_SOFT_FALLBACK || "0") === "1";
      if (req.body?.provider && provider !== "openai" && !softFallback) {
        let detail = null;
        try {
          if (provider === "gemini") {
            // Try once to obtain either a raw preview or the thrown error message for diagnostics
            try {
              const raw = await (await import("../utils/llm.js")).callGeminiStructured({ system, user, schema: tutorJsonSchema });
              if (raw) detail = String(raw).slice(0, 500);
            } catch (e) {
              detail = e?.message || String(e);
            }
          }
        } catch {}
        if (detail) console.error("Gemini structured failure detail:", detail);
        return res.status(502).json({
          error: `Provider '${provider}' unavailable or returned invalid response. Check API key/model configuration.`,
          provider,
          detail,
        });
      }
      // Otherwise (no explicit provider), fallback via OpenAI plain text
      const openaiClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
      const fallback = await openaiClient.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "You are a patient, encouraging programming tutor." },
          { role: "user", content: generatePrompt(skillLevel, topic, language, learningStyle, message) },
        ],
        temperature: 0.7,
        max_tokens: 500,
      });
      const replyText = fallback?.choices?.[0]?.message?.content?.trim() || "";
      // Wrap plain text in a minimal structured object so UI remains consistent
      const minimal = { intent: 'question', message: replyText, conceptTags: [] };
      const normalized = normalizeStructuredResponse(minimal, { intent: 'question', skillLevel, topic, language });
      await addMessage({ userId: req.user.id, conversationId, profileId: profile?.id || null, sender: "bot", text: replyText, structured: normalized });
      return res.json({ reply: replyText, structured: normalized, provider: "openai", template: null });
    }

    // Normalize to ensure hints/nextQuestion/conceptTags are present
    const normalized = normalizeStructuredResponse(structured, { intent: structured?.intent, skillLevel, topic, language });
    const replyText = normalized?.message || "";
    await addMessage({ userId: req.user.id, conversationId, profileId: profile?.id || null, sender: "bot", text: replyText, structured: normalized });

    // Auto-title: on first assistant reply, generate a compact, descriptive title
    let updatedConversation = null;
    try {
      const msgs = await getMessagesByConversation(conversationId, { limit: 5 });
      if (Array.isArray(msgs) && msgs.length === 2) {
        const userFirst = msgs[0]?.text || "";
        const title = proposeAutoTitle({
          message: userFirst,
          intent: normalized?.intent || "",
          conceptTags: Array.isArray(normalized?.conceptTags) ? normalized.conceptTags : [],
          language: language || profile?.language || "",
          topic: topic || profile?.topic || "",
        });
        if (title && title.length) {
          updatedConversation = await updateConversationTitle(conversationId, req.user.id, title);
        }
      }
    } catch {}

    res.json({ reply: replyText, structured: normalized, provider, template, conversation: updatedConversation });
  } catch (error) {
    console.error("Tutor API error:", error.message);
    res.status(500).json({ error: "Something went wrong while contacting the tutor API." });
  }
};

function toTitleCase(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/(^|\s|-|\/)([a-z])/g, (_, p1, p2) => `${p1}${p2.toUpperCase()}`)
    .replace(/\s+/g, ' ')
    .trim();
}

function proposeAutoTitle({ message = "", intent = "", conceptTags = [], language = "", topic = "" } = {}) {
  const clean = (s) => String(s || "").replace(/[\r\n]+/g, ' ').replace(/[`*_#~>]+/g, '').trim();
  const lang = clean(language);
  const top = clean(topic);
  const tags = (Array.isArray(conceptTags) ? conceptTags : []).map(clean).filter(Boolean);
  const msg = clean(message);

  // Primary phrase selection
  let core = '';
  if (top) core = top;
  else if (tags.length) core = tags.slice(0, 2).join(' & ');
  else core = msg.split(/\s+/).slice(0, 5).join(' ');

  // Intent hint
  const intentMap = {
    'explain-code': 'Explained',
    'debug': 'Debugging',
    'generate-exercise': 'Practice',
    'grade': 'Review',
    'hint': 'Hint',
    'question': '',
  };
  const intentWord = intentMap[intent] || '';

  // Compose title
  let title = core;
  if (lang && !new RegExp(`\\b${lang}\\b`, 'i').test(title)) {
    // Prefer "X in Lang" if it reads well
    if (!/\bin\b/i.test(title)) title = `${core} in ${lang}`;
  }
  if (intentWord && !new RegExp(`\\b${intentWord}\\b`, 'i').test(title)) {
    // Prefix for clarity when short
    if (title.split(' ').length <= 3) title = `${intentWord} — ${title}`;
  }

  title = toTitleCase(title).slice(0, 60).replace(/\s+—\s+/g, ' — ');
  return title;
}
