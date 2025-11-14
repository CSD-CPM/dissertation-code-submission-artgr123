import OpenAI from "openai";
import { GoogleGenerativeAI } from "@google/generative-ai";

const openai = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;
const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const STRUCTURED_TEMPERATURE = Number(process.env.LLM_STRUCTURED_TEMPERATURE ?? 0.2);
const STRUCTURED_MAX_TOKENS = Number(process.env.LLM_STRUCTURED_MAX_TOKENS ?? 1200);

// Best-effort JSON repair for truncated or slightly malformed outputs
function tryRepairJson(input) {
  if (!input) return null;
  const stripped = String(input)
    .replace(/```(?:json)?/gi, "")
    .replace(/[\u0000-\u001F\u007F]/g, "") // drop control chars that break JSON
    .trim();
  const start = stripped.indexOf("{");
  if (start === -1) return null;
  let candidate = stripped.slice(start);
  // Remove trailing commas before } or ]
  candidate = candidate.replace(/,(\s*[}\]])/g, "$1");

  // First attempt: walk and cut at the first balanced top-level object end
  try {
    let depth = 0, inString = false, escape = false, endIdx = -1;
    for (let i = 0; i < candidate.length; i++) {
      const ch = candidate[i];
      if (inString) {
        if (escape) { escape = false; }
        else if (ch === "\\") { escape = true; }
        else if (ch === '"') { inString = false; }
      } else {
        if (ch === '"') inString = true;
        else if (ch === '{') depth++;
        else if (ch === '}') { depth--; if (depth === 0) { endIdx = i; break; } }
      }
    }
    if (endIdx !== -1) {
      const slice = candidate.slice(0, endIdx + 1);
      try { return JSON.parse(slice); } catch {}
    }
  } catch {}

  // If we have any closing brace, try slicing to the last one
  let lastBrace = candidate.lastIndexOf("}");
  if (lastBrace !== -1) {
    const slice = candidate.slice(0, lastBrace + 1);
    try { return JSON.parse(slice); } catch {}
  }

  // Balance braces/brackets using a simple stack (ignoring braces inside strings)
  const stack = [];
  let inString = false;
  let escape = false;
  for (let i = 0; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if ((ch === '}' || ch === ']') && stack.length && stack[stack.length - 1] === ch) stack.pop();
  }
  // If ended inside a string, close it
  if (inString) candidate += '"';
  if (stack.length) {
    candidate += stack.reverse().join("");
    // After appending closers, try to parse again (with trailing comma cleanup)
    candidate = candidate.replace(/,(\s*[}\]])/g, "$1");
    try { return JSON.parse(candidate); } catch {}
  }
  return null;
}

// Provider-specific schema helpers
function deepClone(obj) {
  return obj == null ? obj : JSON.parse(JSON.stringify(obj));
}

// For OpenAI json_schema strict: every object must have additionalProperties:false
// and required must include every key in properties. Keep union types (e.g., ["object","null"]).
function toOpenAIStrictSchema(schema) {
  const walk = (node) => {
    if (!node || typeof node !== "object") return node;
    if (Array.isArray(node)) return node.map(walk);

    const out = { ...node };
    const typeVal = out.type;
    const isObjectType = (Array.isArray(typeVal) ? typeVal.includes("object") : typeVal === "object") || !!out.properties;
    const isArrayType = Array.isArray(typeVal) ? typeVal.includes("array") : typeVal === "array";

    if (isObjectType) {
      out.properties = out.properties && typeof out.properties === "object" ? { ...out.properties } : {};
      // Enforce strict objects for OpenAI schema
      out.additionalProperties = false;
      // required must include every key in properties (OpenAI requirement)
      out.required = Object.keys(out.properties);
      for (const k of Object.keys(out.properties)) {
        out.properties[k] = walk(out.properties[k]);
      }
    }
    if (isArrayType) {
      out.items = out.items ? walk(out.items) : { type: "string" };
    }
    return out;
  };
  return walk(deepClone(schema));
}

export async function callOpenAIStructured({ system, user, schema, temperature = STRUCTURED_TEMPERATURE, maxTokens = STRUCTURED_MAX_TOKENS }) {
  if (!openai) throw new Error("OPENAI_API_KEY not set");
  const strictSchema = toOpenAIStrictSchema(schema);
  const messages = [];
  const sys = String(system || "").trim();
  const usr = String(user || "").trim();
  if (sys) messages.push({ role: "system", content: sys + "\n\nOutput must include all top-level fields in the JSON schema; when a section is not applicable, set it to null or an empty array as allowed by the schema." });
  if (usr) messages.push({ role: "user", content: usr });
  if (messages.length === 0) throw new Error("Empty prompt: both system and user are empty");
  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages,
    temperature,
    response_format: { type: "json_schema", json_schema: { name: "TutorResponse", schema: strictSchema, strict: true } },
    max_tokens: maxTokens,
  });
  const content = completion?.choices?.[0]?.message?.content?.trim();
  return content;
}

export async function callGeminiStructured({ system, user, schema, temperature = STRUCTURED_TEMPERATURE, maxTokens = STRUCTURED_MAX_TOKENS }) {
  if (!genAI) throw new Error("GEMINI_API_KEY not set");
  const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });

  const sanitize = (obj) => {
    if (!obj || typeof obj !== "object") return obj;
    const out = Array.isArray(obj) ? [] : {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === "additionalProperties") continue; // Gemini doesn't accept this in responseSchema
      out[k] = sanitize(v);
    }

    // Collapse JSON Schema union types like ["object","null"] to a single primary type for Gemini
    if (out && typeof out === "object" && !Array.isArray(out)) {
      if (Array.isArray(out.type)) {
        const primary = out.type.find((t) => t !== "null") || out.type[0];
        out.type = primary;
      }

      // Ensure reasonable defaults for object/array nodes
      if (out.type === "object") {
        if (!out.properties || typeof out.properties !== "object") {
          out.properties = { raw: { type: "string" } };
        }
      } else if (out.type === "array") {
        if (!out.items || typeof out.items !== "object") {
          out.items = { type: "string" };
        }
      }
    }

    return out;
  };
  const ensureObjectProps = (obj) => {
    if (obj && typeof obj === "object") {
      if (obj.type === "object") {
        if (!obj.properties || Object.keys(obj.properties).length === 0) {
          obj.properties = { raw: { type: "string" } };
        } else {
          for (const key of Object.keys(obj.properties)) {
            obj.properties[key] = ensureObjectProps(obj.properties[key]);
          }
        }
      } else if (obj.type === "array" && obj.items) {
        obj.items = ensureObjectProps(obj.items);
      } else if (obj.properties) {
        for (const key of Object.keys(obj.properties)) {
          obj.properties[key] = ensureObjectProps(obj.properties[key]);
        }
      }
    }
    return obj;
  };
  const geminiSchema = ensureObjectProps(sanitize(schema));
  try {
    const result = await model.generateContent({
      contents: [
        { role: "user", parts: [{ text: `${system}\n\n${user}` }] },
      ],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
        responseMimeType: "application/json",
        responseSchema: geminiSchema,
      },
    });
    const text = result?.response?.text?.() || result?.response?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text;
  } catch (e) {
    console.error("Gemini structured error:", e?.message || e);
    throw e;
  }
}

export async function callTutorStructured({ provider, system, user, schema }) {
  const prov = (provider || process.env.LLM_PROVIDER || "openai").toLowerCase();
  let jsonStr;
  try {
    if (prov === "gemini") {
      jsonStr = await callGeminiStructured({ system, user, schema });
    } else {
      jsonStr = await callOpenAIStructured({ system, user, schema });
    }
    if (!jsonStr) return null;
    // Try parse strictly; if it fails, attempt to salvage JSON from wrapped content
    try {
      return JSON.parse(jsonStr);
    } catch (e1) {
      const stripped = String(jsonStr)
        .replace(/```(?:json)?/gi, "")
        .trim();
      const s = stripped.indexOf("{");
      const e = stripped.lastIndexOf("}");
      if (s !== -1 && e !== -1 && e > s) {
        const inner = stripped.slice(s, e + 1);
        try {
          return JSON.parse(inner);
        } catch (e2) {
          // Try to repair the inner content
          const repairedInner = tryRepairJson(inner);
          if (repairedInner) return repairedInner;
          console.error("Tutor structured call failed: could not parse JSON", { msg: e2?.message || String(e2), preview: inner.slice(0, 240) });
          return null;
        }
      }
      // No closing brace found; attempt repair on the full stripped content
      const repaired = tryRepairJson(stripped);
      if (repaired) return repaired;
      console.error("Tutor structured call failed: invalid JSON format", { preview: stripped.slice(0, 240) });
      return null;
    }
  } catch (e) {
    // Let caller decide on fallback (e.g., OpenAI plain text)
    console.error("Tutor structured call failed:", e?.message || e);
    return null;
  }
}

export async function callLLMText({ provider, system, user, temperature = 0.3, maxTokens = 300 }) {
  const prov = (provider || process.env.LLM_PROVIDER || "openai").toLowerCase();
  try {
    if (prov === "gemini") {
      if (!genAI) throw new Error("GEMINI_API_KEY not set");
      const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
      try {
        const result = await model.generateContent({
          contents: [{ role: "user", parts: [{ text: `${system}\n\n${user}` }] }],
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        });
        return result?.response?.text?.() || result?.response?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      } catch (e) {
        console.error("Gemini text error:", e?.message || e);
        return "";
      }
    } else {
      if (!openai) throw new Error("OPENAI_API_KEY not set");
      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature,
        max_tokens: maxTokens,
      });
      return completion?.choices?.[0]?.message?.content?.trim() || "";
    }
  } catch (e) {
    console.error("callLLMText error:", e?.message || e);
    return "";
  }
}
