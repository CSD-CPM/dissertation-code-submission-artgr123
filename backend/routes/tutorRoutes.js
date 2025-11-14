import express from "express";
import { getTutorResponse } from "../controllers/tutorController.js";
import { requireAuth } from "../middleware/authMiddleware.js";

const router = express.Router();
router.post("/", requireAuth, getTutorResponse);
export default router;
