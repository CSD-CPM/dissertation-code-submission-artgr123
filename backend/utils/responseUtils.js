export function normalizeStructuredResponse(structured, { intent, skillLevel, topic, language } = {}) {
  const s = structured && typeof structured === 'object' ? { ...structured } : {};

  const norm = (v) => (typeof v === 'string' ? v.trim() : v);
  s.intent = norm(s.intent) || intent || 'question';
  s.message = norm(s.message) || '';

  // Concept tags fallback: derive from context
  const tags = Array.isArray(s.conceptTags) ? s.conceptTags.filter(Boolean) : [];
  const add = (x) => {
    if (!x) return;
    const t = String(x).trim();
    if (t && !tags.includes(t)) tags.push(t);
  };
  add(topic);
  add(language);
  if (skillLevel) add(`${skillLevel} level`);
  s.conceptTags = tags.slice(0, 6);

  // Hints fallback
  if (!Array.isArray(s.hints) || s.hints.length === 0) {
    const lang = language || 'your language';
    const byIntent = {
      'debug': [
        'Create a minimal reproducible example and note the exact error message.',
        `Add small print/log statements or a debugger to isolate where it fails in ${lang}.`,
      ],
      'explain-code': [
        'Restate what each section does in your own words.',
        'Run through a small input and track variable changes line by line.',
      ],
      'generate-exercise': [
        `Try writing a tiny function in ${lang} that uses this concept.`,
        'Predict the output before you run it and compare.',
      ],
      'question': [
        `Try a very small example in ${lang} to see the behavior.`,
        'Explain what you expect vs. what you observe.',
      ],
      'hint': [
        'Focus on the next tiny step rather than the full solution.',
        'Identify what information is missing and how to find it.',
      ],
      'grade': [
        'Check correctness first, then readability and edge cases.',
        'Write one test that should pass and one that should fail.',
      ],
    };
    s.hints = byIntent[s.intent] || byIntent['question'];
  }

  // Next question fallback
  if (!s.nextQuestion) {
    const lang = language || 'this language';
    s.nextQuestion = `Would you like a small, runnable example in ${lang} or a quick exercise to practice?`;
  }

  // Drop grading when not explicitly grading to avoid UI showing score
  if ((s.intent || '').toLowerCase() !== 'grade') {
    if (s.grading) delete s.grading;
  }

  // Grading fallbacks: ensure grading object has basic fields so UI can render
  if ((s.intent || '').toLowerCase() === 'grade') {
    const g = s.grading && typeof s.grading === 'object' ? { ...s.grading } : {};
    const failing = Array.isArray(g.failingTests) ? g.failingTests.filter(Boolean) : [];
    const hasFix = !!(g.fixedCode && g.fixedCode.content);
    const fb = Array.isArray(g.feedback) ? g.feedback.filter(Boolean) : [];

    // Derive verdict if missing
    if (!g.verdict) {
      g.verdict = (failing.length > 0 || hasFix) ? 'needs-work' : 'pass';
    }

    // Derive score if missing (simple heuristic)
    if (typeof g.score !== 'number' || !Number.isFinite(g.score)) {
      let score = 100;
      if (failing.length > 0) score = Math.max(40, 100 - 20 * failing.length);
      else if (hasFix) score = 88;
      else if (fb.length > 0) score = 94;
      g.score = score;
    }

    // Ensure feedback array exists
    if (!fb.length && s.message) fb.push(s.message);
    if (!fb.length && Array.isArray(s.hints) && s.hints.length) fb.push(s.hints[0]);
    g.feedback = fb.slice(0, 5);

    s.grading = g;
  }

  return s;
}
