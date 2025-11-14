import jwt from "jsonwebtoken";
import { getUserByUuid, toSafeUser } from "../db/userRepo.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev_secret";

export const requireAuth = async (req, res, next) => {
  try {
    const auth = req.headers.authorization || "";
    const [, token] = auth.split(" ");
    if (!token) return res.status(401).json({ error: "Missing token." });

    const decoded = jwt.verify(token, JWT_SECRET);
    const user = decoded?.sub ? await getUserByUuid(decoded.sub) : null;
    if (!user) return res.status(401).json({ error: "Invalid token." });

    req.user = toSafeUser(user);
    return next();
  } catch (err) {
    return res.status(401).json({ error: "Unauthorized." });
  }
};
