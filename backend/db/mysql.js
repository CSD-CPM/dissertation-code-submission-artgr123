import mysql from "mysql2/promise";
import dotenv from "dotenv";
dotenv.config();

const {
  MYSQL_HOST = "127.0.0.1",
  MYSQL_PORT = 3306,
  MYSQL_USER = "root",
  MYSQL_PASSWORD = "",
  MYSQL_DATABASE = "intelligent_tutor",
} = process.env;

export const pool = mysql.createPool({
  host: MYSQL_HOST,
  port: Number(MYSQL_PORT),
  user: MYSQL_USER,
  password: MYSQL_PASSWORD,
  database: MYSQL_DATABASE,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

export async function ensureSchema() {
  // Create tables if they don't exist (id INT PK, uuid UNIQUE)
  const createUsers = `
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      uuid CHAR(36) NOT NULL UNIQUE,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      skill_level VARCHAR(50) NULL,
      language VARCHAR(100) NULL,
      topic VARCHAR(200) NULL,
      learning_style VARCHAR(100) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const createUserProfiles = `
    CREATE TABLE IF NOT EXISTS user_profiles (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      language VARCHAR(100) NOT NULL,
      skill_level VARCHAR(50) NULL,
      learning_style VARCHAR(100) NULL,
      topic VARCHAR(200) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY uniq_user_profile (user_id, language)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const createConversations = `
    CREATE TABLE IF NOT EXISTS conversations (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      profile_id INT NULL,
      title VARCHAR(255) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_conv_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_conv_profile FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const createMessages = `
    CREATE TABLE IF NOT EXISTS messages (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      conversation_id INT NULL,
      profile_id INT NULL,
      sender VARCHAR(10) NOT NULL,
      text TEXT NOT NULL,
      structured TEXT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_messages_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_messages_conv FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL,
      CONSTRAINT fk_messages_profile FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const createPromptTemplates = `
    CREATE TABLE IF NOT EXISTS prompt_templates (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      skill_level VARCHAR(50) NULL,
      learning_style VARCHAR(100) NULL,
      language VARCHAR(100) NULL,
      topic VARCHAR(200) NULL,
      intent VARCHAR(50) NULL,
      system_text TEXT NOT NULL,
      user_template TEXT NOT NULL,
      guidelines JSON NULL,
      priority INT NOT NULL DEFAULT 0,
      active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_match (active, intent, skill_level, learning_style, language, topic, priority)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  const conn = await pool.getConnection();
  try {
    await conn.query(createUsers);
    await conn.query(createUserProfiles);
    await conn.query(createConversations);
    await conn.query(createMessages);
    await conn.query(createPromptTemplates);

    // Seed prompt templates if table is empty
    await seedPromptTemplates(conn);
    // Always try to seed language/topic specific templates (idempotent by name)
    await seedLanguageTopicTemplates(conn);

    // Backfill older schemas without IF NOT EXISTS by checking INFORMATION_SCHEMA
    const [cols] = await conn.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'messages'`,
      [MYSQL_DATABASE]
    );
    const colNames = new Set(cols.map((r) => r.COLUMN_NAME));

    // Determine conversations.id data type (BIGINT vs INT) to align referencing column type
    const [convIdInfo] = await conn.query(
      `SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'conversations' AND COLUMN_NAME = 'id'`,
      [MYSQL_DATABASE]
    );
    const convIdType = (convIdInfo[0]?.DATA_TYPE || 'bigint').toUpperCase(); // default to BIGINT

    if (!colNames.has("conversation_id")) {
      try {
        await conn.query(`ALTER TABLE messages ADD COLUMN conversation_id ${convIdType} NULL`);
      } catch (e) {
        if (e?.errno !== 1060) throw e; // 1060 duplicate column
      }
    } else {
      // If conversation_id exists but with a different type, modify it
      const [msgConvInfo] = await conn.query(
        `SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'conversation_id'`,
        [MYSQL_DATABASE]
      );
      const currentType = (msgConvInfo[0]?.DATA_TYPE || '').toUpperCase();
      if (currentType && currentType !== convIdType) {
        await conn.query(`ALTER TABLE messages MODIFY COLUMN conversation_id ${convIdType} NULL`);
      }
    }
    if (!colNames.has("profile_id")) {
      try {
        await conn.query("ALTER TABLE messages ADD COLUMN profile_id INT NULL");
      } catch (e) {
        if (e?.errno !== 1060) throw e;
      }
    }

    // Add structured column if missing (use TEXT for broad compatibility)
    if (!colNames.has("structured")) {
      try {
        await conn.query("ALTER TABLE messages ADD COLUMN structured TEXT NULL");
      } catch (e) {
        if (e?.errno !== 1060) throw e;
      }
    }

    // No-op: metadata columns are not required in the simple schema

    // Add FKs if missing; ignore duplicate constraint errors
    try {
      await conn.query(
        "ALTER TABLE messages ADD CONSTRAINT fk_messages_conv FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL"
      );
    } catch (e) {
      if (![1826, 1005, 1022].includes(e?.errno)) {
        // Non-duplicate errors
        throw e;
      }
    }
    try {
      await conn.query(
        "ALTER TABLE messages ADD CONSTRAINT fk_messages_profile FOREIGN KEY (profile_id) REFERENCES user_profiles(id) ON DELETE SET NULL"
      );
    } catch (e) {
      if (![1826, 1005, 1022].includes(e?.errno)) {
        throw e;
      }
    }
  } finally {
    conn.release();
  }
}

async function seedPromptTemplates(conn) {
  try {
    const [rows] = await conn.query("SELECT COUNT(*) AS cnt FROM prompt_templates");
    const count = rows?.[0]?.cnt || 0;
    if (count > 0) return; // do not insert duplicates

    const intents = [
      {
        key: "question",
        system: "You are a patient programming tutor helping to answer questions.",
        guidelines: [
          "Clarify the goal, then propose a short path.",
          "Offer one check-for-understanding question."
        ],
      },
      {
        key: "debug",
        system: "You are a pragmatic debugging assistant.",
        guidelines: [
          "Request a minimal reproducible example and environment details.",
          "List likely causes and a prioritized investigation path."
        ],
      },
      {
        key: "explain-code",
        system: "You explain code line-by-line before summarizing intent.",
        guidelines: [
          "Call out pitfalls and alternatives briefly.",
          "Use concise, accurate technical language."
        ],
      },
      {
        key: "generate-exercise",
        system: "You create short, hands-on programming exercises with hints.",
        guidelines: [
          "Provide small, runnable tasks.",
          "Ask one follow-up question to deepen understanding."
        ],
      },
      {
        key: "hint",
        system: "You offer Socratic hints without revealing full solutions upfront.",
        guidelines: [
          "Give a nudge, not the full answer.",
          "Encourage the learner to articulate next steps."
        ],
      },
    ];

    // 5 variants per intent = 25 templates
    const variants = [
      { name: "Beginner Visual", skill_level: "beginner", learning_style: "visual" },
      { name: "Beginner Textual", skill_level: "beginner", learning_style: "textual" },
      { name: "Intermediate Hands-on", skill_level: "intermediate", learning_style: "hands-on" },
      { name: "Advanced Textual", skill_level: "advanced", learning_style: "textual" },
      { name: "Advanced Visual", skill_level: "advanced", learning_style: "visual" },
    ];

    const userTemplate = (
      "Learner profile: skill=${skillLevel}, style=${learningStyle}, lang=${language}, topic=${topic}\n" +
      "Recent:\n${recentTranscript}\n\nTask:\n${message}"
    );

    const insertSql = `
      INSERT INTO prompt_templates
        (name, skill_level, learning_style, language, topic, intent, system_text, user_template, guidelines, priority, active)
      VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, 1)`;

    let priorityBase = 100;
    for (const intent of intents) {
      let pr = priorityBase;
      for (const v of variants) {
        const name = `${v.name} • ${intent.key}`;
        const guidelinesJson = JSON.stringify([
          ...intent.guidelines,
          ...(v.learning_style === "visual" ? ["Use simple ASCII diagrams or annotated code."] : []),
          ...(v.learning_style === "textual" ? ["Favor succinct prose and definitions."] : []),
          ...(v.learning_style === "hands-on" ? ["Suggest a quick try-it task."] : []),
          (v.skill_level === "beginner" ? "Avoid jargon; define terms briefly." : null),
          (v.skill_level === "intermediate" ? "Discuss patterns and trade-offs." : null),
          (v.skill_level === "advanced" ? "Mention performance and edge cases." : null),
        ].filter(Boolean));
        await conn.execute(insertSql, [
          name,
          v.skill_level,
          v.learning_style,
          intent.key,
          intent.system,
          userTemplate,
          guidelinesJson,
          pr,
        ]);
        pr -= 1;
      }
      priorityBase -= 5;
    }
  } catch (e) {
    // Do not block startup on seed issues; log silently to console
    console.error("Seed prompt templates failed:", e?.message || e);
  }
}

// Insert language/topic specific templates if missing (by unique name)
async function seedLanguageTopicTemplates(conn) {
  const templates = [
    // Python
    { name: "Python • Loops • Question", intent: "question", language: "Python", topic: "loops", system: "You are a Python tutor focusing on control flow.", guidelines: ["Use short runnable examples.", "Contrast for vs while briefly."] },
    { name: "Python • Loops • Exercise", intent: "generate-exercise", language: "Python", topic: "loops", system: "You create short Python loop exercises.", guidelines: ["Provide a small task and ask a check-for-understanding question."] },
    { name: "Python • Recursion • Question", intent: "question", language: "Python", topic: "recursion", system: "You explain recursion with base/recursive steps.", guidelines: ["Start from base case, then the recurrence."] },
    { name: "Python • Data Structures • Question", intent: "question", language: "Python", topic: "lists and dicts", system: "You explain Python lists and dicts with idiomatic patterns.", guidelines: ["Show list/dict literals and comprehensions."] },
    // JavaScript
    { name: "JavaScript • Async/Await • Question", intent: "question", language: "JavaScript", topic: "async/await", system: "You explain JS async/await and promises.", guidelines: ["Show try/catch and error propagation briefly."] },
    { name: "JavaScript • Array Methods • Exercise", intent: "generate-exercise", language: "JavaScript", topic: "array methods", system: "You give small tasks using map/filter/reduce.", guidelines: ["Favor pure functions and clear examples."] },
    { name: "JavaScript • Debug • Question", intent: "debug", language: "JavaScript", topic: "runtime errors", system: "You help debug common JS runtime errors.", guidelines: ["Ask for stack trace and minimal repro."] },
    // Java
    { name: "Java • OOP • Question", intent: "question", language: "Java", topic: "OOP", system: "You explain Java classes, interfaces, and inheritance.", guidelines: ["Discuss encapsulation and immutability briefly."] },
    { name: "Java • Exceptions • Question", intent: "question", language: "Java", topic: "exceptions", system: "You explain checked vs unchecked and try/catch patterns.", guidelines: ["Show try-with-resources example."] },
    { name: "Java • Generics • Exercise", intent: "generate-exercise", language: "Java", topic: "generics", system: "You propose short tasks using generics.", guidelines: ["Ask to parametrize a container and explain type erasure briefly."] },
    // SQL
    { name: "SQL • Joins • Question", intent: "question", language: "SQL", topic: "joins", system: "You explain INNER/LEFT/RIGHT/FULL joins with diagrams.", guidelines: ["Emphasize ON vs WHERE semantics."] },
    { name: "SQL • Aggregation • Exercise", intent: "generate-exercise", language: "SQL", topic: "aggregation", system: "You write small GROUP BY exercises.", guidelines: ["Ask for COUNT/SUM with HAVING."] },
    { name: "SQL • Indexing • Question", intent: "question", language: "SQL", topic: "indexing", system: "You explain indexing and query plans succinctly.", guidelines: ["Warn about over-indexing and write overhead."] },
  ];

  const insertSql = `
    INSERT INTO prompt_templates
      (name, skill_level, learning_style, language, topic, intent, system_text, user_template, guidelines, priority, active)
    VALUES (?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, 1)`;

  const userTemplate = (
    "Learner profile: skill=${skillLevel}, style=${learningStyle}, lang=${language}, topic=${topic}\n" +
    "Recent:\n${recentTranscript}\n\nTask:\n${message}"
  );

  for (const t of templates) {
    try {
      const [rows] = await conn.query("SELECT id FROM prompt_templates WHERE name = ? LIMIT 1", [t.name]);
      if (rows.length > 0) continue; // already exists
      const guidelinesJson = JSON.stringify(t.guidelines || []);
      // Higher priority than generic seeds to prefer specific matches
      const priority = 300;
      await conn.execute(insertSql, [
        t.name,
        t.language,
        t.topic,
        t.intent,
        t.system,
        userTemplate,
        guidelinesJson,
        priority,
      ]);
    } catch (e) {
      // continue seeding others
    }
  }
}
