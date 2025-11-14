import express from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { getProfilesByUser, createProfile, updateProfile, getProfileById } from "../db/profileRepo.js";

const router = express.Router();

router.get("/", requireAuth, async (req, res) => {
  const profiles = await getProfilesByUser(req.user.id);
  res.json({ profiles });
});

router.post("/", requireAuth, async (req, res) => {
  const { language, skillLevel, learningStyle, topic } = req.body || {};
  if (!language) return res.status(400).json({ error: "language is required" });
  try {
    const created = await createProfile(req.user.id, { language, skillLevel, learningStyle, topic });
    res.status(201).json({ profile: created });
  } catch (e) {
    res.status(500).json({ error: "Failed to create profile" });
  }
});

router.patch("/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const current = await getProfileById(id);
  if (!current || current.userId !== req.user.id) return res.status(404).json({ error: "Not found" });
  try {
    const updated = await updateProfile(id, req.body || {});
    res.json({ profile: updated });
  } catch (e) {
    res.status(500).json({ error: "Failed to update profile" });
  }
});

export default router;

