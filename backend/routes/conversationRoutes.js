import express from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { createConversation, getConversationsByUser, updateConversationTitle, deleteConversation } from "../db/chatRepo.js";
import { getProfileById } from "../db/profileRepo.js";

const router = express.Router();

router.get("/", requireAuth, async (req, res) => {
  const list = await getConversationsByUser(req.user.id);
  res.json({ conversations: list });
});

router.post("/", requireAuth, async (req, res) => {
  const { profileId, title } = req.body || {};
  if (profileId) {
    const profile = await getProfileById(Number(profileId));
    if (!profile || profile.userId !== req.user.id) return res.status(404).json({ error: "Profile not found" });
  }
  const conv = await createConversation({ userId: req.user.id, profileId: profileId ? Number(profileId) : null, title });
  res.status(201).json({ conversation: conv });
});

export default router;

// Update title
router.patch("/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { title } = req.body || {};
  try {
    const updated = await updateConversationTitle(id, req.user.id, title);
    if (!updated) return res.status(404).json({ error: "Conversation not found" });
    res.json({ conversation: updated });
  } catch (e) {
    res.status(500).json({ error: "Failed to update conversation" });
  }
});

// Delete conversation
router.delete("/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const ok = await deleteConversation(id, req.user.id);
    if (!ok) return res.status(404).json({ error: "Conversation not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: "Failed to delete conversation" });
  }
});
