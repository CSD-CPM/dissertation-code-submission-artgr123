export const generatePrompt = (skillLevel, topic, language, learningStyle, message) => {
  return `Explain or assist with the topic "${topic}" in ${language} 
to a ${skillLevel} learner who prefers ${learningStyle} learning.

User message: ${message}

Be clear, encouraging, and provide examples or exercises when useful.`;
};

// Structured prompt for programming tutoring
export const generateStructuredPrompt = ({
  skillLevel = "",
  topic = "",
  language = "",
  learningStyle = "",
  message = "",
  conversationSummary = "",
  recentTranscript = "",
}) => {
  const system = `You are an expert, patient programming tutor.
  - Adapt explanations to the learner's skill level and preferred learning style.
  - Use short, step-by-step guidance and ask one check-for-understanding question.
  - Prefer Socratic hints before revealing complete solutions.
  - When you include code, use fenced blocks with the correct language tag.
  - Keep responses concise and focused on the exact question.
  - Prioritize the user's latest message over older context.
  - If the latest message shifts topic, treat it as a new question and ignore unrelated prior turns.
  - Provide concept tags to support mastery tracking.
  - Always include 2-3 hints, one next question, and 3-6 concept tags in your JSON (even if generic).
  - Return ONLY a single JSON object that conforms to the schema. Do not include any extra prose or code fences.
  - Do not include Markdown formatting (like **bold**, backticks) inside JSON string values; use plain text.
  - Keep the message field under ~120 words; keep each hint a single short sentence.
  - Keep total response compact; avoid long code or multi-screen text.
  - Do not exceed approximately 1200 tokens for the JSON output.
  - If intent is 'generate-exercise', populate the 'exercise' object with: a concise prompt, optional starterCode (small), and a complete solution. Keep hints progressive (subtle to direct).
  - Only answer programming-related questions; politely refuse other domains.
  - If asked broadly about your capabilities, list only programming topics and tasks (languages, debugging, algorithms, systems, tooling).`.replace(/\n\s+/g, "\n");

  const user = `Learner profile:
  - Skill level: ${skillLevel || "unspecified"}
  - Language: ${language || "unspecified"}
  - Preferred style: ${learningStyle || "unspecified"}
  - Current topic: ${topic || "unspecified"}

  Conversation summary (optional): ${conversationSummary || "(none)"}
  Recent turns (latest first):
  ${recentTranscript || "(none)"}

  Task: Answer the learner's request and return a JSON object that conforms to the provided schema.

  Learner message:
  ${message}`.replace(/\n\s+/g, "\n");

  return { system, user };
};

// JSON schema for the model's response
export const tutorJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    intent: {
      type: "string",
      enum: [
        "question",
        "debug",
        "explain-code",
        "generate-exercise",
        "grade",
        "hint",
      ],
    },
    message: { type: "string" },
    hints: { type: "array", items: { type: "string" } },
    nextQuestion: { type: "string" },
    code: {
      type: ["object", "null"],
      additionalProperties: false,
      properties: {
        language: { type: "string" },
        filename: { type: "string" },
        content: { type: "string" },
      },
      required: ["language", "filename", "content"],
    },
    tests: {
      type: ["array", "null"],
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          language: { type: "string" },
          content: { type: "string" },
        },
        required: ["name", "language", "content"],
      },
    },
    grading: {
      type: ["object", "null"],
      additionalProperties: false,
      properties: {
        score: { type: "number" },
        verdict: { type: "string" },
        feedback: { type: "array", items: { type: "string" } },
        rubric: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              criterion: { type: "string" },
              score: { type: "number" },
              outOf: { type: "number" },
              comment: { type: "string" },
            },
            required: ["criterion", "score", "outOf", "comment"],
          },
        },
        failingTests: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              name: { type: "string" },
              reason: { type: "string" },
            },
            required: ["name", "reason"],
          },
        },
        fixedCode: {
          type: ["object", "null"],
          additionalProperties: false,
          properties: {
            language: { type: "string" },
            filename: { type: "string" },
            content: { type: "string" },
          },
          required: ["language", "filename", "content"],
        },
      },
      required: ["score", "verdict", "feedback", "rubric", "failingTests", "fixedCode"],
    },
    exercise: {
      type: ["object", "null"],
      additionalProperties: false,
      properties: {
        prompt: { type: "string" },
        difficulty: { type: "string" },
        starterCode: {
          type: ["object", "null"],
          additionalProperties: false,
          properties: {
            language: { type: "string" },
            filename: { type: "string" },
            content: { type: "string" },
          },
          required: ["language", "filename", "content"],
        },
        solution: {
          type: ["object", "null"],
          additionalProperties: false,
          properties: {
            language: { type: "string" },
            filename: { type: "string" },
            content: { type: "string" },
          },
          required: ["language", "filename", "content"],
        },
      },
      required: ["prompt", "difficulty", "starterCode", "solution"],
    },
    conceptTags: { type: "array", items: { type: "string" } },
    actions: {
      type: ["array", "null"],
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          type: { type: "string" },
          payload: { type: ["object", "null"], additionalProperties: false, properties: {} },
        },
        required: ["type", "payload"],
      },
    },
  },
  required: [
    "intent",
    "message",
    "hints",
    "nextQuestion",
    "conceptTags"
  ],
};

// New: choose prompt from DB templates with fallback to the generator above
import { findBestTemplate, interpolate, cleanTextBlocks } from "../db/templateRepo.js";

export async function choosePromptFromDb({
  skillLevel = "",
  topic = "",
  language = "",
  learningStyle = "",
  message = "",
  conversationSummary = "",
  recentTranscript = "",
  intentPreference = "",
  capabilitiesMode = false,
}) {
  const tpl = await findBestTemplate({
    skillLevel: skillLevel || null,
    learningStyle: learningStyle || null,
    language: language || null,
    topic: topic || null,
    intent: intentPreference || null,
  });

  if (!tpl) {
    const fallback = generateStructuredPrompt({
      skillLevel,
      topic,
      language,
      learningStyle,
      message,
      conversationSummary,
      recentTranscript,
    });
    return { ...fallback, template: null };
  }

  const lines = [];
  lines.push(tpl.systemText || "You are a helpful tutor.");
  if (Array.isArray(tpl.guidelines)) {
    for (const g of tpl.guidelines) lines.push(String(g));
  }
  if (capabilitiesMode) {
    lines.push("User asks about your capabilities; ignore prior transcript for this turn.");
    lines.push("Respond briefly with programming areas and tasks you support: languages, debugging, algorithms, data structures, systems, tooling, tests, code review, exercises.");
  }
  lines.push(
    "Only answer programming-related questions; politely refuse other domains. If asked broadly about your capabilities, list only programming topics and tasks (languages, debugging, algorithms, systems, tooling)."
  );
  lines.push(
    "Prioritize the latest user message over the transcript; if it changes topic, ignore unrelated prior turns and focus on the new topic."
  );
  lines.push(
    "Always include 2-3 hints, one next question, and 3-6 concept tags in your JSON (even if generic)."
  );
  lines.push(
    "Return ONLY a single JSON object that conforms to the schema. Do not include any extra prose or code fences."
  );
  lines.push(
    "Do not include Markdown formatting (like **bold**, backticks) inside JSON string values; use plain text."
  );
  lines.push(
    "Keep the message under ~120 words; each hint one short sentence. Keep the overall JSON compact (avoid long code)."
  );
  lines.push(
    "Do not exceed approximately 1200 tokens in total output."
  );
  lines.push(
    "If intent is 'generate-exercise', populate the 'exercise' object (prompt, optional starterCode, complete solution). Keep hints progressive from subtle to direct."
  );
  lines.push(
    "If intent is 'grade', populate 'grading' with: score (0-100), verdict ('pass'|'needs-work'), 3-5 feedback bullets, rubric items, failingTests (simulated), and an optional fixedCode only if needed."
  );
  lines.push(
    "If the intent is 'generate-exercise', populate the 'exercise' object with: a concise prompt, optional starterCode (small, focused), and a complete solution. Keep hints progressive (from subtle to direct)."
  );
  if (language) {
    lines.push(
      `Constrain all explanations and code to ${language}. If asked about another language, politely refuse and suggest focusing on ${language}.`
    );
  }
  const system = lines.join("\n");

  let user = cleanTextBlocks(
    interpolate(
      tpl.userTemplate || "${message}",
      { skillLevel, topic, language, learningStyle, message, conversationSummary, recentTranscript },
      { defaults: { skillLevel: "unspecified", learningStyle: "unspecified", language: "unspecified", topic: "unspecified" } }
    )
  );
  if (capabilitiesMode) {
    user = cleanTextBlocks(String(message || "What can I ask you about?").trim());
  }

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

  return { system, user, template };
}
