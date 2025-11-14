import { promises as fs } from "fs";
import path from "path";

const dataDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "data");
const usersFile = path.join(dataDir, "users.json");

async function ensureStore() {
  try {
    await fs.mkdir(dataDir, { recursive: true });
    await fs.access(usersFile).catch(async () => {
      await fs.writeFile(usersFile, "[]", "utf-8");
    });
  } catch {}
}

export async function getAllUsers() {
  await ensureStore();
  const raw = await fs.readFile(usersFile, "utf-8");
  return JSON.parse(raw || "[]");
}

export async function getUserByEmail(email) {
  const users = await getAllUsers();
  return users.find((u) => u.email?.toLowerCase() === String(email).toLowerCase());
}

export async function getUserById(id) {
  const users = await getAllUsers();
  return users.find((u) => u.id === id);
}

export async function saveUser(user) {
  const users = await getAllUsers();
  users.push(user);
  await fs.writeFile(usersFile, JSON.stringify(users, null, 2), "utf-8");
  return user;
}

