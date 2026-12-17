import session from "express-session";
import type Database from "better-sqlite3";

type SessionCallback = (error?: Error | null, value?: session.SessionData | null) => void;
type StoreCallback = (error?: Error | null) => void;

export class SQLiteSessionStore extends session.Store {
  constructor(private readonly db: Database.Database) {
    super();
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        sid TEXT PRIMARY KEY,
        expires INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires);
    `);
  }

  get(sid: string, callback: SessionCallback): void {
    try {
      const row = this.db
        .prepare("SELECT expires, data FROM sessions WHERE sid = ?")
        .get(sid) as { expires: number; data: string } | undefined;
      if (!row) {
        callback(null, null);
        return;
      }
      if (row.expires <= Date.now()) {
        this.db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
        callback(null, null);
        return;
      }
      callback(null, JSON.parse(row.data) as session.SessionData);
    } catch (error) {
      callback(error instanceof Error ? error : new Error("Unable to read session."));
    }
  }

  set(sid: string, value: session.SessionData, callback?: StoreCallback): void {
    try {
      this.db
        .prepare(
          `INSERT INTO sessions (sid, expires, data) VALUES (?, ?, ?)
           ON CONFLICT(sid) DO UPDATE SET expires = excluded.expires, data = excluded.data`,
        )
        .run(sid, this.expiry(value), JSON.stringify(value));
      callback?.(null);
    } catch (error) {
      callback?.(error instanceof Error ? error : new Error("Unable to save session."));
    }
  }

  touch(sid: string, value: session.SessionData, callback?: StoreCallback): void {
    try {
      this.db.prepare("UPDATE sessions SET expires = ? WHERE sid = ?").run(this.expiry(value), sid);
      callback?.(null);
    } catch (error) {
      callback?.(error instanceof Error ? error : new Error("Unable to refresh session."));
    }
  }

  destroy(sid: string, callback?: StoreCallback): void {
    try {
      this.db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
      callback?.(null);
    } catch (error) {
      callback?.(error instanceof Error ? error : new Error("Unable to remove session."));
    }
  }

  private expiry(value: session.SessionData): number {
    const expires = value.cookie.expires?.getTime();
    return Number.isFinite(expires) ? expires! : Date.now() + 1000 * 60 * 60 * 24;
  }
}
