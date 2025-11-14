import express from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { getMessagesByUser, getMessagesByConversation } from "../db/chatRepo.js";

const router = express.Router();

router.get("/history", requireAuth, async (req, res) => {
  try {
    const limit = Number(req.query.limit || 100);
    const conversationId = req.query.conversationId ? Number(req.query.conversationId) : null;
    const messages = conversationId
      ? await getMessagesByConversation(conversationId, { limit })
      : await getMessagesByUser(req.user.id, { limit });
    res.json({ messages });
  } catch (err) {
    res.status(500).json({ error: "Failed to load history." });
  }
});

export default router;
