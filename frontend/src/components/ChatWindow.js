import React, { useEffect, useRef, useState } from "react";
import { sendMessage } from "../services/api";
import { getProfiles, createProfile } from "../services/profile";
import { getConversations, createConversation, getHistory, renameConversation, deleteConversationApi } from "../services/chat";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneLight } from "react-syntax-highlighter/dist/esm/styles/prism";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import "./ChatWindow.css";
import { listTemplates, getTemplate, previewTemplateById } from "../services/templates";
export default function ChatWindow({ profile, token, onLogout }) {
  // Core UI state
  const [chat, setChat] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  // Profiles / conversations
  const [profiles, setProfiles] = useState([]);
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [selectedConversationId, setSelectedConversationId] = useState(null);
  // UI helpers
  const [provider, setProvider] = useState("openai");
  const [dark, setDark] = useState(false);
  const [intent, setIntent] = useState(() => {
    try { return localStorage.getItem("intent") || "question"; } catch { return "question"; }
  });
  const [showJump, setShowJump] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openConvMenu, setOpenConvMenu] = useState(null);
  // Templates panel state
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState("");
  const [templateQuery, setTemplateQuery] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [selectedTemplatePreview, setSelectedTemplatePreview] = useState(null);
  const [gradeOpen, setGradeOpen] = useState({});
  const [gradeText, setGradeText] = useState({});
  // Refs
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const inputRef = useRef(null);
  const inflightRef = useRef(null);
  const codeTheme = dark ? oneDark : oneLight;
  // Auto-resize composer textarea (ChatGPT-like)
  const autoResizeTextarea = () => {
    try {
      const el = inputRef.current;
      if (!el) return;
      el.style.height = 'auto';
      const maxPx = Math.max(160, Math.floor(window.innerHeight * 0.4)); // up to 40vh
      const next = Math.min(el.scrollHeight, maxPx);
      el.style.height = `${next}px`;
      el.style.overflowY = el.scrollHeight > next ? 'auto' : 'hidden';
    } catch {}
  };
  // Toasts
  const showToast = (text, type = "info", ttl = 1800) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((list) => [...list, { id, text, type }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), ttl);
  };
  // Load initial data
  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const [{ profiles }, { conversations }] = await Promise.all([
          getProfiles(token),
          getConversations(token),
        ]);
        setProfiles(profiles || []);
        setConversations(conversations || []);
        if (profiles?.length) setSelectedProfileId(profiles[0].id);
        if (conversations?.length) {
          setSelectedConversationId(conversations[0].id);
          await loadHistory(conversations[0].id);
        }
      } catch (e) {
        showToast(e?.message || "Failed to load data", "error", 3000);
      }
    })();
  }, [token]);
  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat, loading]);
  // Grow textarea as user types
  useEffect(() => { autoResizeTextarea(); }, [message]);
  useEffect(() => {
    const onResize = () => autoResizeTextarea();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useEffect(() => {
    try { localStorage.setItem("intent", intent || ""); } catch {}
  }, [intent]);
  const onMessagesScroll = () => {
    try {
      const el = messagesContainerRef.current;
      if (!el) return;
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
      setShowJump(!nearBottom);
    } catch {}
  };

  const selectedProfile = profiles.find((p) => p.id === selectedProfileId) || {};
  // Account card info (from app-level profile)
  const accountName = (() => {
    const n = profile?.name || profile?.fullName || profile?.email || "You";
    if (typeof n !== 'string') return 'You';
    if (n.includes('@')) return n.split('@')[0];
    return n;
  })();
  const accountInitials = (() => {
    try {
      const letters = (accountName.match(/\b\w/g) || []).slice(0, 2).join('').toUpperCase();
      return letters || 'YO';
    } catch { return 'YO'; }
  })();
  const accountPlan = profile?.plan || 'Student Plan';

  // Close Templates modal or Sidebar on Escape
  useEffect(() => {
    if (!templatesOpen && !sidebarOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        if (templatesOpen) setTemplatesOpen(false);
        if (sidebarOpen) setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [templatesOpen, sidebarOpen]);

  // Templates helpers
  const openTemplatesPanel = async () => {
    setTemplatesOpen(true);
    if (!token) return;
    setTemplatesLoading(true);
    setTemplatesError("");
    try {
      const { templates } = await listTemplates(token);
      setTemplates(templates || []);
    } catch (e) {
      setTemplatesError(e?.message || "Failed to load templates");
    } finally {
      setTemplatesLoading(false);
    }
  };

  const handleSelectTemplate = async (tpl) => {
    if (!token) return;
    setSelectedTemplate(tpl);
    setSelectedTemplatePreview(null);
    try { await getTemplate(token, tpl.id); } catch {}
  };

  const handlePreviewSelectedTemplate = async () => {
    if (!token || !selectedTemplate) return;
    try {
      const { preview } = await previewTemplateById(token, selectedTemplate.id, {
        skillLevel: selectedProfile?.skillLevel || "",
        learningStyle: selectedProfile?.learningStyle || "",
        language: selectedProfile?.language || "",
        topic: selectedProfile?.topic || "",
        message: message || "",
      });
      setSelectedTemplatePreview(preview);
    } catch (e) {
      showToast(e?.message || "Preview failed", "error");
    }
  };

  const handleUseTemplate = async (mode = 'user') => {
    if (!selectedTemplate) return;
    // Set intent from template if provided
    if (selectedTemplate.intent) setIntent(selectedTemplate.intent);
    // Ensure we have a preview
    let prev = selectedTemplatePreview;
    if (!prev) {
      try {
        const { preview } = await previewTemplateById(token, selectedTemplate.id, {
          skillLevel: selectedProfile?.skillLevel || "",
          learningStyle: selectedProfile?.learningStyle || "",
          language: selectedProfile?.language || "",
          topic: selectedProfile?.topic || "",
          message: message || "",
        });
        prev = preview;
        setSelectedTemplatePreview(preview);
      } catch (e) {
        showToast(e?.message || "Preview failed", "error");
        return;
      }
    }
    const next = mode === 'system' ? (prev?.system || "") : (prev?.user || "");
    setMessage(next);
    setTemplatesOpen(false);
  };
  // Data helpers
  const loadHistory = async (conversationId) => {
    if (!token || !conversationId) return;
    const { messages } = await getHistory(token, { conversationId });
    const mapped = (messages || []).map((m) => ({ sender: m.sender, text: m.text, createdAt: m.createdAt, structured: m.structured || null }));
    setChat(mapped);
  };
  const handleCreateProfile = async () => {
    if (!token) return;
    const language = window.prompt("New profile language (e.g., Python, Java)");
    if (!language) return;
    try {
      const { profile } = await createProfile(token, { language });
      const next = [...profiles, profile];
      setProfiles(next);
      setSelectedProfileId(profile.id);
    } catch (e) { showToast(e?.message || "Failed to create profile", "error"); }
  };
  const handleCreateConversation = async () => {
    if (!token) return null;
    try {
      const { conversation } = await createConversation(token, { profileId: selectedProfileId, title: null });
      setConversations((prev) => [conversation, ...prev]);
      setSelectedConversationId(conversation.id);
      setChat([]);
      return conversation.id;
    } catch (e) { showToast(e?.message || "Failed to create conversation", "error"); return null; }
  };
  const handleSelectConversation = async (id) => {
    setSelectedConversationId(id);
    await loadHistory(id);
  };
  // Auto intent for exercise
  const detectIntentForMessage = (txt) => {
    const t = String(txt || "").toLowerCase();
    const wantsExercise = /(give|create|make|need|generate|want|show)( me)? (an? )?(exercise|practice|task|challenge)/i.test(t)
      || /(practice|exercise|task|challenge) (please|now|for me)?/i.test(t)
      || /^exercise[:\s]/i.test(t)
      || /can you (give|make|create|generate).*(exercise|practice)/i.test(t);
    if (wantsExercise) return "generate-exercise";
    return "";
  };
  // Send
  const handleSend = async () => {
    if (!message.trim() || !token) return;
    // Local exercise section toggles via plain text commands
    if (handleLocalExerciseCommand(message)) { setMessage(""); return; }
    const autoIntent = detectIntentForMessage(message);
    const chosenIntent = (intent === "question" && autoIntent) ? autoIntent : intent;
    if (chosenIntent !== intent && autoIntent) setIntent(autoIntent);
    let convId = selectedConversationId;
    if (!convId) {
      convId = await handleCreateConversation();
      if (!convId) return;
    }
    const userMsg = { sender: "user", text: message, createdAt: new Date().toISOString() };
    setChat((prev) => [...prev, userMsg]);
    setMessage("");
    setLoading(true);
    try {
      const controller = new AbortController();
      inflightRef.current = controller;
      const response = await sendMessage(token, {
        conversationId: convId,
        profileId: selectedProfileId,
        message,
        provider,
        intent: chosenIntent || undefined,
      }, { signal: controller.signal });
      inflightRef.current = null;
      const reply = (response.reply || "").trim();
      const structured = response.structured || null;
      setChat((prev) => [...prev, { sender: "bot", text: reply, createdAt: new Date().toISOString(), structured }]);
      if (response.conversation && response.conversation.id) {
        const conv = response.conversation;
        setConversations((prev) => {
          const idx = prev.findIndex((c) => c.id === conv.id);
          if (idx === -1) return [conv, ...prev];
          const next = [...prev];
          next[idx] = { ...prev[idx], ...conv };
          return next;
        });
      }
    } catch (e) {
      inflightRef.current = null;
      if (e?.name === "AbortError") { setLoading(false); return; }
      const base = e?.message || "Something went wrong. Please try again.";
      const detail = e?.body?.detail ? ` — ${e.body.detail}` : "";
      showToast(`${base}${detail}`.slice(0, 300), "error", 3500);
    } finally {
      setLoading(false);
    }
  };
  const handleTextareaKey = (e) => {
    if (e.key === "Enter" && (!e.shiftKey || e.ctrlKey || e.metaKey)) {
      if (loading) { e.preventDefault(); return; }
      e.preventDefault();
      handleSend();
    }
  };
  const handleLocalExerciseCommand = (text) => {
    try {
      const t = (text || "").toLowerCase();
      const idx = findLastExerciseIndex();
      if (idx === -1) return false;
      const on = /(show|reveal)/.test(t);
      const off = /(hide|close)/.test(t);
      if (!on && !off) return false;
      const wantsStarter = /(starter|starter code)/.test(t);
      const wantsSolution = /(answer|solution|final code)/.test(t);
      const wantsHint = /hint/.test(t);
      if (wantsStarter) setReveal(idx, "starter", on);
      if (wantsSolution) setReveal(idx, "solution", on);
      if (wantsHint) setReveal(idx, "hint", on);
      return wantsStarter || wantsSolution || wantsHint;
    } catch { return false; }
  };
  const findLastExerciseIndex = () => {
    for (let i = chat.length - 1; i >= 0; i--) if (chat[i].sender === "bot" && chat[i]?.structured?.exercise?.prompt) return i; return -1;
  };
  // Exercise reveal state
  const [exerciseReveal, setExerciseReveal] = useState({});
  const exKey = (i, kind) => `${i}:${kind}`;
  const isRevealed = (i, kind) => !!exerciseReveal[exKey(i, kind)];
  const setReveal = (i, kind, value) => setExerciseReveal((s) => ({ ...s, [exKey(i, kind)]: !!value }));
  const toggleReveal = (i, kind) => setExerciseReveal((s) => ({ ...s, [exKey(i, kind)]: !s[exKey(i, kind)] }));
  // UI helpers
  const copyText = (txt) => navigator.clipboard?.writeText(txt).then(() => showToast("Copied", "success")).catch(() => showToast("Copy failed", "error"));

  // Markdown renderer with ChatGPT-style code blocks (copy button + syntax highlight)
  const Markdown = ({ text }) => (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        code({ node, inline, className, children, ...props }) {
          const raw = String(children || "");
          const content = raw.replace(/\n$/, "");
          // Treat short, single-line fenced blocks as inline to avoid big gaps
          const isSingleLine = !/\n/.test(content);
          const short = content.trim().length <= 40;
          if (inline || (isSingleLine && short)) {
            return <code className={className} {...props}>{children}</code>;
          }
          const match = /language-([a-zA-Z0-9+#-]+)/.exec(className || "");
          const lang = (match && match[1]) || "text";
          const lines = content.split(/\n/).length;
          const compact = lines <= 6 && content.length <= 320;
          return (
            <div className={`code-wrapper ${compact ? 'compact' : ''}`}>
              <button className="copy-btn" onClick={() => copyText(content)} type="button">Copy</button>
              <span className="code-lang">{lang}</span>
              <SyntaxHighlighter style={codeTheme} language={lang} PreTag="div" wrapLongLines>
                {content}
              </SyntaxHighlighter>
            </div>
          );
        },
      }}
    >
      {text}
    </ReactMarkdown>
  );

  // Grading submit
  const submitGrade = async (i) => {
    const code = (gradeText[i] || "").trim();
    if (!code || !token) return;
    let convId = selectedConversationId;
    if (!convId) {
      convId = await handleCreateConversation();
      if (!convId) return;
    }
    setLoading(true);
    try {
      const controller = new AbortController();
      inflightRef.current = controller;
      const response = await sendMessage(token, {
        conversationId: convId,
        profileId: selectedProfileId,
        message: "Please grade my answer.",
        provider,
        intent: 'grade',
        studentCode: code,
      }, { signal: controller.signal });
      inflightRef.current = null;
      setGradeOpen((s) => ({ ...s, [i]: false }));
      const reply = (response.reply || '').trim();
      const structured = response.structured || null;
      setChat((prev) => [...prev, { sender: 'bot', text: reply, createdAt: new Date().toISOString(), structured }]);
    } catch (e) {
      inflightRef.current = null;
      showToast(e?.message || 'Grading failed. Please try again.', 'error', 3000);
    } finally {
      setLoading(false);
    }
  };
  // Render helpers
  const renderExplanation = (explanation, i) => {
    const long = explanation.length > 900 || (explanation.match(/\n/g) || []).length > 20;
    const expanded = !long || !!exerciseReveal[i];
    return (
      <>
        <div className="section-title">Explanation</div>
        <div className={`collapsible ${expanded ? 'expanded' : ''}`}>
          <Markdown text={explanation} />
        </div>
        {long && (
          <div style={{ marginTop: 6 }}>
            <button className="profile-pill pill-sm" onClick={() => setExerciseReveal((s) => ({ ...s, [i]: !s[i] }))}>
              {exerciseReveal[i] ? "Show less" : "Show more"}
            </button>
          </div>
        )}
      </>
    );
  };
  return (
    <div className={`chat-container ${dark ? "dark" : ""} ${sidebarOpen ? 'sidebar-open' : ''}`}>
      <div className="chat-body">
        {/* Sidebar */}
        <aside className="chat-sidebar">
          <div className="sidebar-header">
            <button className="new-chat" onClick={handleCreateConversation} disabled={!token}>+ New Chat</button>
          </div>
          <div className="account-card" title={profile?.email || ''}>
            <div className="avatar" aria-hidden="true">{accountInitials}</div>
            <div className="account-meta">
              <div className="account-name">{accountName}</div>
              <div className="account-plan">{accountPlan}</div>
            </div>
          </div>
          <div className="sidebar-section">
            <div className="sidebar-label">Profiles</div>
            <div className="profile-list">
              {profiles.map((p) => (
                <button key={p.id} className={`profile-pill ${selectedProfileId === p.id ? "active" : ""}`} onClick={() => setSelectedProfileId(p.id)}>
                  {p.language}
                </button>
              ))}
              <button className="add-profile" onClick={handleCreateProfile} title="Add profile">+</button>
            </div>
          </div>
          <div className="sidebar-section" style={{ flex: 1, minHeight: 0 }}>
            <div className="sidebar-label">Conversations</div>
            <div className="conversation-list">
              {conversations.map((c) => (
                <div key={c.id} className={`conversation-item ${selectedConversationId === c.id ? "active" : ""}`} onClick={() => handleSelectConversation(c.id)}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.title || `Conversation ${c.id}`}</span>
                  <span onClick={(e) => e.stopPropagation()} style={{ position: 'relative' }}>
                    <button
                      className="kebab-btn"
                      onClick={(e) => {
                        e.preventDefault();
                        setOpenConvMenu((open) => (open === c.id ? null : c.id));
                      }}
                      aria-haspopup="menu"
                      aria-expanded={openConvMenu === c.id}
                    >
                      ...
                    </button>
                    {openConvMenu === c.id && (
                      <div className="kebab-menu" role="menu">
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(c.title || `Conversation ${c.id}`)
                              .then(() => showToast('Copied', 'success'))
                              .catch(() => showToast('Copy failed', 'error'));
                            setOpenConvMenu(null);
                          }}
                        >Copy title</button>
                        <button
                          onClick={async () => {
                            const name = window.prompt('Rename conversation', c.title || '');
                            if (name == null) return;
                            try {
                              const { conversation } = await renameConversation(token, c.id, name);
                              setConversations((list) => list.map((x) => (x.id === c.id ? conversation : x)));
                            } catch {}
                            setOpenConvMenu(null);
                          }}
                        >Rename</button>
                        <button
                          className="danger"
                          onClick={async () => {
                            const ok = window.confirm('Delete this conversation? This cannot be undone.');
                            if (!ok) return;
                            try {
                              await deleteConversationApi(token, c.id);
                              setConversations((list) => list.filter((x) => x.id !== c.id));
                              if (selectedConversationId === c.id) {
                                setSelectedConversationId(null);
                                setChat([]);
                              }
                            } catch (e) {
                              showToast(e?.message || 'Delete failed', 'error');
                            } finally {
                              setOpenConvMenu(null);
                            }
                          }}
                        >Delete</button>
                      </div>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
        {sidebarOpen && (<div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />)}
        {/* Main */}
        <main className="chat-main">
          <div className="chat-header">
            <div className="chat-header-left">
              <button className="icon-btn sidebar-toggle" aria-label="Toggle sidebar" onClick={() => setSidebarOpen((s) => !s)}>
                <svg className="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                </svg>
              </button>
              <span>Intelligent Programming Tutor</span>
              {profiles.find((p) => p.id === selectedProfileId) && (
                <span className="chip">{profiles.find((p) => p.id === selectedProfileId)?.language}</span>
              )}
            </div>
            <div>
              <select value={provider} onChange={(e) => setProvider(e.target.value)} className="profile-pill" style={{ marginRight: 8 }}>
                <option value="openai">OpenAI</option>
                <option value="gemini">Gemini</option>
              </select>
              <button className="profile-pill" onClick={openTemplatesPanel} style={{ marginRight: 8 }}>Templates</button>
              <button className="profile-pill" onClick={() => setDark((d) => !d)}>{dark ? "Light" : "Dark"} mode</button>
              {onLogout && <button className="profile-pill" style={{ marginLeft: 8 }} onClick={onLogout}>Logout</button>}
            </div>
          </div>
          {templatesOpen && (
            <div className="templates-overlay" onClick={(e) => { if (e.target === e.currentTarget) setTemplatesOpen(false); }}>
              <div className="templates-modal">
                <div className="templates-panel">
                  <div className="panel-header">
                    <strong>Templates</strong>
                    <div className="controls">
                      <input className="pill-input" placeholder="Filter by name or intent..." value={templateQuery} onChange={(e) => setTemplateQuery(e.target.value)} />
                      <button className="profile-pill" onClick={() => setTemplatesOpen(false)}>Close</button>
                    </div>
                  </div>
                  {templatesError && <div style={{ color: "var(--danger)", marginBottom: 8 }}>{templatesError}</div>}
                  <div className="templates-columns">
                    <div className="templates-list">
                      {templatesLoading ? (
                        <div style={{ padding: 8 }}>Loading...</div>
                      ) : (
                        (() => {
                          const q = templateQuery.toLowerCase();
                          const filtered = (templates || []).filter((t) => !q || String(t.name || "").toLowerCase().includes(q) || String(t.intent || "").toLowerCase().includes(q));
                          const general = filtered.filter((t) => !t.language);
                          const byLang = new Map();
                          for (const t of filtered) {
                            if (!t.language) continue;
                            const key = String(t.language);
                            if (!byLang.has(key)) byLang.set(key, []);
                            byLang.get(key).push(t);
                          }
                          const renderGroup = (title, items) => (
                            <details key={title}>
                              <summary>{title}</summary>
                              {items.map((t) => (
                                <div
                                  key={t.id}
                                  className={`list-item ${selectedTemplate?.id === t.id ? 'selected' : ''}`}
                                  onClick={() => handleSelectTemplate(t)}
                                >
                                  <div className="title">{t.name}</div>
                                  <div className="meta">#{t.id} • {t.intent || "(no intent)"}</div>
                                </div>
                              ))}
                            </details>
                          );
                          return (
                            <div>
                              {general.length ? renderGroup('General', general) : null}
                              {Array.from(byLang.keys()).sort((a, b) => a.localeCompare(b)).map((lang) => renderGroup(lang, byLang.get(lang)))}
                            </div>
                          );
                        })()
                      )}
                    </div>
                    <div className="template-detail">
                      {selectedTemplate ? (
                        <>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <div>
                          <div style={{ fontWeight: 600 }}>{selectedTemplate.name} (#{selectedTemplate.id})</div>
                          <div style={{ fontSize: 12, opacity: 0.8 }}>
                            Intent {selectedTemplate.intent || "-"} • Skill {selectedTemplate.skillLevel || "-"} • Style {selectedTemplate.learningStyle || "-"} • Lang {selectedTemplate.language || "-"} • Topic {selectedTemplate.topic || "-"}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button className="profile-pill" onClick={() => handleUseTemplate('system')}>Paste System</button>
                          <button className="profile-pill" onClick={() => handleUseTemplate('user')}>Paste User</button>
                          <button className="profile-pill" onClick={handlePreviewSelectedTemplate}>Preview with current profile</button>
                        </div>
                      </div>
                      {selectedTemplatePreview && (
                        <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                          <div>
                            <div style={{ opacity: 0.7, marginBottom: 4 }}>System</div>
                            <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>{selectedTemplatePreview.system}</pre>
                          </div>
                          <div>
                            <div style={{ opacity: 0.7, marginBottom: 4 }}>User</div>
                            <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>{selectedTemplatePreview.user}</pre>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div style={{ opacity: 0.8 }}>Select a template from the list to view details.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
          <div className="chat-messages" ref={messagesContainerRef} onScroll={onMessagesScroll}>
            {chat.map((m, i) => (
              <div key={i} className={`message ${m.sender}`}>
                {m.sender === "bot" ? (
                  <div className="message-body">
                    {/* Exercise */}
                    {m.structured?.exercise?.prompt ? (
                      <div className="exercise">
                        <div className="section-title">Exercise{m.structured?.exercise?.difficulty ? ` — ${m.structured.exercise.difficulty}` : ""}</div>
                        <div>{m.structured.exercise.prompt}</div>
                        <div className="exercise-actions">
                          {Array.isArray(m.structured?.hints) && m.structured.hints.length > 0 && (
                            <button
                              className="profile-pill pill-sm"
                              onClick={() => toggleReveal(i, 'hint')}
                              title={isRevealed(i, 'hint') ? 'Hide hint' : 'Show hint'}
                              aria-label={isRevealed(i, 'hint') ? 'Hide hint' : 'Show hint'}
                            >
                              {isRevealed(i, 'hint') ? 'Hide hint' : 'Show hint'}
                            </button>
                          )}
                          {m.structured?.exercise?.starterCode?.content && (
                            <button
                              className="profile-pill pill-sm"
                              onClick={() => toggleReveal(i, 'starter')}
                              title={isRevealed(i, 'starter') ? 'Hide starter code' : 'Show starter code'}
                              aria-label={isRevealed(i, 'starter') ? 'Hide starter code' : 'Show starter code'}
                            >
                              {isRevealed(i, 'starter') ? 'Hide starter' : 'Show starter'}
                            </button>
                          )}
                          {m.structured?.exercise?.solution?.content && (
                            <button
                              className="profile-pill pill-sm"
                              onClick={() => toggleReveal(i, 'solution')}
                              title={isRevealed(i, 'solution') ? 'Hide solution' : 'Reveal solution'}
                              aria-label={isRevealed(i, 'solution') ? 'Hide solution' : 'Reveal solution'}
                            >
                              {isRevealed(i, 'solution') ? 'Hide solution' : 'Reveal solution'}
                            </button>
                          )}
                          <button
                            className="profile-pill pill-sm"
                            onClick={() => setGradeOpen((s) => ({ ...s, [i]: !s[i] }))}
                            title={gradeOpen[i] ? 'Close grading panel' : 'Open grading panel'}
                            aria-expanded={!!gradeOpen[i]}
                          >
                            {gradeOpen[i] ? 'Cancel' : 'Check my answer'}
                          </button>
                        </div>
                        {gradeOpen[i] && (
                          <div style={{ marginTop: 8, border: '1px solid var(--divider, #e6e6e6)', borderRadius: 10, padding: 8 }}>
                            <div style={{ fontSize: 13, opacity: 0.8, marginBottom: 6 }}>Paste your code below and click Check (Ctrl/⌘+Enter).</div>
                            <textarea
                              rows={8}
                              style={{ width: '100%', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace', borderRadius: 8, padding: 8, border: '1px solid var(--divider, #e6e6e6)' }}
                              placeholder={`Paste ${m.structured?.exercise?.starterCode?.language || 'your'} solution here...`}
                              value={gradeText[i] || ''}
                              onChange={(e) => setGradeText((s) => ({ ...s, [i]: e.target.value }))}
                              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submitGrade(i); } }}
                            />
                            <div style={{ display: 'flex', gap: 8, marginTop: 6, justifyContent: 'flex-end' }}>
                              <button className="profile-pill pill-sm" onClick={() => copyText(gradeText[i] || '')} title="Copy code to clipboard">Copy</button>
                              <button className="profile-pill pill-sm" onClick={() => setGradeText((s) => ({ ...s, [i]: '' }))} title="Clear input">Clear</button>
                              <button className="send-btn" onClick={() => submitGrade(i)} disabled={loading || !token} title="Submit for grading">Check</button>
                            </div>
                          </div>
                        )}
                        {isRevealed(i, 'hint') && Array.isArray(m.structured?.hints) && m.structured.hints.length > 0 && (
                          <div className="callout" style={{ marginTop: 8 }}>
                            <div className="section-title">Hint</div>
                            <ul style={{ margin: 0, paddingLeft: 18 }}>
                              {m.structured.hints.map((h, idx) => (<li key={idx}>{h}</li>))}
                            </ul>
                          </div>
                        )}
                        {isRevealed(i, 'starter') && m.structured?.exercise?.starterCode?.content && (
                          <div className="code-example" style={{ marginTop: 8 }}>
                            <div className="section-title">Starter Code{m.structured.exercise.starterCode.filename ? ` — ${m.structured.exercise.starterCode.filename}` : ''}</div>
                        <div className="code-wrapper">
                          <button className="copy-btn" onClick={() => copyText(m.structured.exercise.starterCode.content)} type="button">Copy</button>
                          <span className="code-lang">{m.structured.exercise.starterCode.language || 'text'}</span>
                          <SyntaxHighlighter style={codeTheme} language={m.structured.exercise.starterCode.language || 'javascript'} PreTag="div" wrapLongLines>
                            {m.structured.exercise.starterCode.content}
                          </SyntaxHighlighter>
                        </div>
                          </div>
                        )}
                        {isRevealed(i, 'solution') && m.structured?.exercise?.solution?.content && (
                          <div className="code-example" style={{ marginTop: 8 }}>
                            <div className="section-title">Solution{m.structured.exercise.solution.filename ? ` — ${m.structured.exercise.solution.filename}` : ''}</div>
                        <div className="code-wrapper">
                          <button className="copy-btn" onClick={() => copyText(m.structured.exercise.solution.content)} type="button">Copy</button>
                          <span className="code-lang">{m.structured.exercise.solution.language || 'text'}</span>
                          <SyntaxHighlighter style={codeTheme} language={m.structured.exercise.solution.language || 'javascript'} PreTag="div" wrapLongLines>
                            {m.structured.exercise.solution.content}
                          </SyntaxHighlighter>
                        </div>
                          </div>
                        )}
                      </div>
                    ) : null}

                    {/* Grading results */}
                    {m.structured?.grading ? (
                      <div style={{ marginTop: 10, border: '1px solid var(--divider, #e6e6e6)', borderRadius: 10, padding: 10 }}>
                        <div style={{ fontWeight: 700 }}>
                          {typeof m.structured.grading.score === 'number' ? `Score: ${Math.round(m.structured.grading.score)}` : ''}
                          {m.structured.grading.verdict ? ` — ${m.structured.grading.verdict}` : ''}
                        </div>
                        {Array.isArray(m.structured.grading.feedback) && m.structured.grading.feedback.length ? (
                          <ul style={{ marginTop: 6 }}>
                            {m.structured.grading.feedback.slice(0,5).map((f, idx) => (<li key={idx}>{f}</li>))}
                          </ul>
                        ) : null}
                        {Array.isArray(m.structured.grading.failingTests) && m.structured.grading.failingTests.length ? (
                          <details style={{ marginTop: 8 }}>
                            <summary>Failing Tests</summary>
                            <ul style={{ marginTop: 6 }}>
                              {m.structured.grading.failingTests.map((t, idx) => (<li key={idx}><b>{t.name || `Test ${idx+1}`}</b>: {t.reason || ''}</li>))}
                            </ul>
                          </details>
                        ) : null}
                        {Array.isArray(m.structured.grading.rubric) && m.structured.grading.rubric.length ? (
                          <details style={{ marginTop: 8 }}>
                            <summary>Rubric</summary>
                            <div style={{ marginTop: 6 }}>
                              {m.structured.grading.rubric.map((r, idx) => (
                                <div key={idx} style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
                                  <div style={{ minWidth: 120, fontWeight: 600 }}>{r.criterion || `Item ${idx+1}`}</div>
                                  <div style={{ minWidth: 80 }}>{typeof r.score === 'number' && typeof r.outOf === 'number' ? `${r.score}/${r.outOf}` : ''}</div>
                                  <div style={{ flex: 1 }}>{r.comment || ''}</div>
                                </div>
                              ))}
                            </div>
                          </details>
                        ) : null}
                        {m.structured.grading.fixedCode?.content ? (
                          <div className="code-example" style={{ marginTop: 8 }}>
                            <div className="section-title">Suggested Fix{m.structured.grading.fixedCode.filename ? ` — ${m.structured.grading.fixedCode.filename}` : ''}</div>
                            <div className="code-wrapper">
                              <button className="copy-btn" onClick={() => copyText(m.structured.grading.fixedCode.content)} type="button">Copy</button>
                              <span className="code-lang">{m.structured.grading.fixedCode.language || 'text'}</span>
                              <SyntaxHighlighter style={codeTheme} language={m.structured.grading.fixedCode.language || 'javascript'} PreTag="div" wrapLongLines>
                                {m.structured.grading.fixedCode.content}
                              </SyntaxHighlighter>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    {/* Explanation */}
                    {(() => {
                      const explanation = (m.text || "").trim() || (m.structured?.message || "").trim();
                      if (!explanation) return null;
                      return renderExplanation(explanation, i);
                    })()}
                    {/* Hints */}
                    {Array.isArray(m.structured?.hints) && m.structured.hints.length ? (
                      <details className="hints">
                        <summary>Hints</summary>
                        <ul>
                          {m.structured.hints.map((h, idx) => (<li key={idx}>{h}</li>))}
                        </ul>
                      </details>
                    ) : null}
                    {/* Next Question */}
                    {m.structured?.nextQuestion ? (
                      <div className="callout">
                        <div className="section-title">Next Question</div>
                        <div>{m.structured.nextQuestion}</div>
                      </div>
                    ) : null}
                    {/* Concept Tags */}
                    {Array.isArray(m.structured?.conceptTags) && m.structured.conceptTags.length ? (
                      <div className="concept-tags">
                        <div className="section-title">Concept Tags</div>
                        <div className="chips">
                          {m.structured.conceptTags.map((t, idx) => (<span className="chip" key={idx}>{t}</span>))}
                        </div>
                      </div>
                    ) : null}
                    {/* Code Example */}
                    {m.structured?.code?.content ? (
                      <div className="code-example">
                        <div className="section-title">Code Example{m.structured.code.filename ? ` — ${m.structured.code.filename}` : ''}</div>
                        <div className="code-wrapper">
                          <button className="copy-btn" onClick={() => copyText(m.structured.code.content)} type="button">Copy</button>
                          <span className="code-lang">{m.structured.code.language || 'text'}</span>
                          <SyntaxHighlighter style={codeTheme} language={m.structured.code.language || 'javascript'} PreTag="div" wrapLongLines>
                            {m.structured.code.content}
                          </SyntaxHighlighter>
                        </div>
                      </div>
                    ) : null}
                    {/* Tests */}
                    {Array.isArray(m.structured?.tests) && m.structured.tests.length ? (
                      <details className="tests">
                        <summary>Tests</summary>
                        {m.structured.tests.map((tst, idx) => (
                          <div key={idx} style={{ marginTop: 8 }}>
                            <div className="section-title">{tst.name || `Test ${idx + 1}`}</div>
                            <div className="code-wrapper">
                              <button className="copy-btn" onClick={() => copyText(tst.content || "")} type="button">Copy</button>
                              <span className="code-lang">{tst.language || 'text'}</span>
                              <SyntaxHighlighter style={codeTheme} language={tst.language || 'javascript'} PreTag="div" wrapLongLines>
                                {tst.content || ""}
                              </SyntaxHighlighter>
                            </div>
                          </div>
                        ))}
                      </details>
                    ) : null}
                  </div>
                ) : (
                  <div className="message-body">{m.text || ""}</div>
                )}
                <span className="timestamp">{(() => {
                  try {
                    const ts = m.createdAt;
                    let d;
                    if (typeof ts === 'number') {
                      d = new Date(ts < 1e12 ? ts * 1000 : ts);
                    } else if (typeof ts === 'string') {
                      d = new Date(ts);
                    } else {
                      d = new Date();
                    }
                    if (isNaN(d.getTime())) d = new Date();
                    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                  } catch { return ''; }
                })()}</span>
              </div>
            ))}
            {showJump && (
              <button className="jump-latest" aria-label="Jump to latest" title="Jump to latest" onClick={() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); setShowJump(false); }}>
                <svg className="icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path fill="currentColor" d="M12 16.5c-.26 0-.51-.1-.71-.29l-6-6 1.41-1.41L12 13.79l5.29-5.29 1.41 1.41-6 6c-.2.19-.45.29-.71.29z"/></svg>
              </button>
            )}
            {loading && <div className="typing">Tutor is typing...</div>}
            <div ref={messagesEndRef} />
          </div>
          {/* Composer */}
          <div className="chat-input">
            <div className="composer">
              <div className="stack-controls">
                <select value={intent} onChange={(e) => setIntent(e.target.value)} className="profile-pill pill-sm">
                  <option value="">Intent: auto</option>
                  <option value="question">question</option>
                  <option value="debug">debug</option>
                  <option value="explain-code">explain-code</option>
                  <option value="generate-exercise">generate-exercise</option>
                  <option value="grade">grade</option>
                  <option value="hint">hint</option>
                </select>
                <button className="profile-pill pill-sm" onClick={() => { setIntent('question'); setMessage('What can I ask you about?'); }}>What can I ask?</button>
              </div>
              <textarea
                ref={inputRef}
                rows={1}
                className="composer-input"
                value={message}
                placeholder="Ask a question"
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={handleTextareaKey}
              />
              {loading ? (
                <button className="stop-btn" onClick={() => { try { inflightRef.current?.abort(); } catch {} setLoading(false); }}>Stop</button>
              ) : (
                <button className="send-btn" onClick={handleSend} disabled={loading || !token} aria-label="Send">
                  <svg className="icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
                  <span className="label">Send</span>
                </button>
              )}
            </div>
          </div>
        </main>
      </div>
      {/* Toasts */}
      <div className="toast-container">
        {toasts.map((t) => (<div key={t.id} className={`toast ${t.type || 'info'}`}>{t.text}</div>))}
      </div>
    </div>
  );
}
