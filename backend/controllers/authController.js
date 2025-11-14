import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";
import { getUserByEmail, getUserById, getUserByUuid, createUser, toSafeUser } from "../db/userRepo.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev_secret";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

const signToken = (userOrUuid, email) => {
  const uuid = typeof userOrUuid === "string" ? userOrUuid : userOrUuid?.uuid;
  const mail = email || userOrUuid?.email;
  return jwt.sign({ sub: uuid, email: mail }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
};

export const register = async (req, res) => {
  try {
    const { email, password, skillLevel, language, topic, learningStyle } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: "Email and password are required." });

    const existing = await getUserByEmail(email);
    if (existing) return res.status(409).json({ error: "User already exists." });

    const passwordHash = await bcrypt.hash(password, 10);
    const uuid = uuidv4();
    const created = await createUser({ email, passwordHash, profile: { skillLevel, language, topic, learningStyle }, uuid });

    const token = signToken(created.uuid, created.email);
    const safeUser = toSafeUser(created);
    return res.status(201).json({ token, user: safeUser });
  } catch (err) {
    console.error("Auth register error:", err.message);
    return res.status(500).json({ error: "Registration failed." });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: "Email and password are required." });

    const user = await getUserByEmail(email);
    if (!user) return res.status(401).json({ error: "Invalid credentials." });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials." });

    const token = signToken(user.uuid, user.email);
    const safeUser = toSafeUser(user);
    return res.json({ token, user: safeUser });
  } catch (err) {
    console.error("Auth login error:", err.message);
    return res.status(500).json({ error: "Login failed." });
  }
};

export const getUserFromToken = async (token) => {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (!decoded?.sub) return null;
    return await getUserById(decoded.sub);
  } catch {
    return null;
  }
};
