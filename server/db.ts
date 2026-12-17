import "./config.js";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const databasePath = resolve(process.env.FANNY_DATABASE_PATH ?? "data/fanny.sqlite");
mkdirSync(dirname(databasePath), { recursive: true });

export const db: Database.Database = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    banned INTEGER NOT NULL DEFAULT 0 CHECK (banned IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_active TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE INDEX IF NOT EXISTS messages_created_at_idx ON messages(created_at);
`);

export interface UserRecord {
  id: number;
  username: string;
  role: "user" | "admin";
  banned: 0 | 1;
  created_at: string;
  last_active: string;
}

export function findUserById(id: number): UserRecord | undefined {
  return db
    .prepare(
      "SELECT id, username, role, banned, created_at, last_active FROM users WHERE id = ?",
    )
    .get(id) as UserRecord | undefined;
}

export function seedAdministrator(username: string, password: string): void {
  const existing = db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(username) as { id: number } | undefined;

  if (existing) {
    db.prepare("UPDATE users SET role = 'admin', banned = 0 WHERE id = ?").run(existing.id);
    return;
  }

  const passwordHash = bcrypt.hashSync(password, 12);
  db.prepare(
    "INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'admin')",
  ).run(username, passwordHash);
}
