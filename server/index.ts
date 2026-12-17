import "./config.js";
import bcrypt from "bcryptjs";
import express from "express";
import session from "express-session";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { isIP } from "node:net";
import { domainToASCII } from "node:url";
import { db, findUserById, seedAdministrator, type UserRecord } from "./db.js";
import { SQLiteSessionStore } from "./session-store.js";
import type { AuthenticatedRequest } from "./types.js";

const port = Number(process.env.PORT ?? 3001);
const sessionSecret = process.env.SESSION_SECRET;
const adminUsername = process.env.FANNY_ADMIN_USERNAME;
const adminPassword = process.env.FANNY_ADMIN_PASSWORD;
const allowedProxyHosts = parseAllowedHosts(process.env.FANNY_PROXY_ALLOWED_HOSTS ?? "");
const wispUrl = parseWispUrl(process.env.FANNY_WISP_URL);
const proxyEgressEnforced = process.env.FANNY_PROXY_EGRESS_ENFORCED === "true";

if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error("Set SESSION_SECRET to a private random value of at least 32 characters.");
}
if (!adminUsername || !adminPassword) {
  throw new Error("Set FANNY_ADMIN_USERNAME and FANNY_ADMIN_PASSWORD before starting Fanny.");
}
if (adminPassword.length < 8) {
  throw new Error("FANNY_ADMIN_PASSWORD must be at least 8 characters.");
}
if (!/^[a-zA-Z0-9_-]{3,24}$/.test(adminUsername)) {
  throw new Error("FANNY_ADMIN_USERNAME must be 3–24 letters, numbers, underscores, or hyphens.");
}

function parseAllowedHosts(value: string): string[] {
  const hosts = value.split(",").map((host) => host.trim()).filter(Boolean);
  return [...new Set(hosts.map((host) => {
    const ascii = domainToASCII(host.toLowerCase().replace(/\.$/, ""));
    if (
      !ascii ||
      isIP(ascii) ||
      !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(ascii)
    ) {
      throw new Error(`Invalid FANNY_PROXY_ALLOWED_HOSTS entry: ${host}`);
    }
    return ascii;
  }))];
}

function parseWispUrl(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("FANNY_WISP_URL must be a valid WebSocket URL.");
  }
  const localDevelopmentSocket =
    process.env.NODE_ENV !== "production" &&
    url.protocol === "ws:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "wss:" && !localDevelopmentSocket) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("FANNY_WISP_URL must use wss:// (ws:// is allowed only for a local development server).");
  }
  return url.href;
}

seedAdministrator(adminUsername, adminPassword);

const app = express();
const server = createServer(app);
const websocketServer = new WebSocketServer({ noServer: true });
const connectedUsers = new Map<number, Set<WebSocket>>();
const userSockets = new Map<WebSocket, number>();

const sessionMiddleware = session({
  store: new SQLiteSessionStore(db),
  name: "fanny.sid",
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 24 * 7,
  },
});

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'", "ws:", "wss:"],
        frameSrc: ["'self'"],
      },
    },
  }),
);
app.use(express.json({ limit: "16kb" }));
app.use(sessionMiddleware);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

function isSameOrigin(req: express.Request): boolean {
  const origin = req.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.get("host");
  } catch {
    return false;
  }
}

app.use("/api", (req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && !isSameOrigin(req)) {
    res.status(403).json({ error: "Cross-origin request rejected." });
    return;
  }
  next();
});

function getCurrentUser(req: express.Request): UserRecord | undefined {
  const userId = req.session.userId;
  return userId ? findUserById(userId) : undefined;
}

function requireAuth(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction): void {
  const user = getCurrentUser(req);
  if (!user || user.banned) {
    req.session.destroy(() => undefined);
    res.status(401).json({ error: "Please sign in to continue." });
    return;
  }
  req.user = user;
  db.prepare("UPDATE users SET last_active = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?")
    .run(user.id);
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction): void {
  if (req.user?.role !== "admin") {
    res.status(403).json({ error: "Administrator access required." });
    return;
  }
  next();
}

function publicUser(user: UserRecord) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    createdAt: user.created_at,
    lastActive: user.last_active,
  };
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/api/browser/config", requireAuth, (_req, res) => {
  const enabled = Boolean(wispUrl && allowedProxyHosts.length && proxyEgressEnforced);
  res.json({
    enabled,
    allowedHosts: allowedProxyHosts,
    wispUrl: enabled ? wispUrl : null,
    reason: enabled
      ? null
      : "Browsing needs an explicit host allowlist and an egress-restricted Wisp endpoint.",
  });
});

app.get("/api/auth/me", (req, res) => {
  const user = getCurrentUser(req);
  if (!user || user.banned) {
    res.json({ user: null });
    return;
  }
  res.json({ user: publicUser(user) });
});

app.post("/api/auth/signup", authLimiter, async (req, res, next) => {
  const { username, password } = req.body as { username?: unknown; password?: unknown };
  if (
    typeof username !== "string" ||
    !/^[a-zA-Z0-9_-]{3,24}$/.test(username) ||
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128
  ) {
    res.status(400).json({
      error: "Choose a 3–24 character username and a password of at least 8 characters.",
    });
    return;
  }

  try {
    const hash = await bcrypt.hash(password, 12);
    const result = db
      .prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)")
      .run(username, hash);
    req.session.regenerate((error) => {
      if (error) {
        next(error);
        return;
      }
      req.session.userId = Number(result.lastInsertRowid);
      req.session.save((saveError) => {
        if (saveError) {
          next(saveError);
          return;
        }
        res.status(201).json({ user: publicUser(findUserById(Number(result.lastInsertRowid))!) });
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) {
      res.status(409).json({ error: "That username is already taken." });
      return;
    }
    next(error);
  }
});

app.post("/api/auth/login", authLimiter, async (req, res, next) => {
  const { username, password } = req.body as { username?: unknown; password?: unknown };
  if (typeof username !== "string" || typeof password !== "string") {
    res.status(400).json({ error: "Enter your username and password." });
    return;
  }
  const record = db
    .prepare("SELECT id, password_hash FROM users WHERE username = ?")
    .get(username) as { id: number; password_hash: string } | undefined;
  if (!record || !(await bcrypt.compare(password, record.password_hash))) {
    res.status(401).json({ error: "That username and password don't match." });
    return;
  }
  const user = findUserById(record.id);
  if (!user || user.banned) {
    res.status(403).json({ error: "This account is currently unavailable." });
    return;
  }

  req.session.regenerate((error) => {
    if (error) {
      next(error);
      return;
    }
    req.session.userId = user.id;
    req.session.save((saveError) => {
      if (saveError) {
        next(saveError);
        return;
      }
      res.json({ user: publicUser(user) });
    });
  });
});

app.post("/api/auth/logout", requireAuth, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) {
      next(error);
      return;
    }
    res.clearCookie("fanny.sid", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
    res.status(204).end();
  });
});

app.patch("/api/auth/password", requireAuth, async (req: AuthenticatedRequest, res, next) => {
  const { currentPassword, newPassword } = req.body as {
    currentPassword?: unknown;
    newPassword?: unknown;
  };
  if (
    typeof currentPassword !== "string" ||
    typeof newPassword !== "string" ||
    newPassword.length < 8 ||
    newPassword.length > 128
  ) {
    res.status(400).json({ error: "Enter your current password and a new password of at least 8 characters." });
    return;
  }
  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(req.user!.id) as { password_hash: string } | undefined;
  if (!row || !(await bcrypt.compare(currentPassword, row.password_hash))) {
    res.status(400).json({ error: "Your current password is incorrect." });
    return;
  }
  const hash = await bcrypt.hash(newPassword, 12);
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, req.user!.id);
  res.json({ ok: true });
});

app.get("/api/chat/users", requireAuth, (_req, res) => {
  const users = db
    .prepare("SELECT id, username FROM users WHERE banned = 0 ORDER BY username COLLATE NOCASE")
    .all() as Array<{ id: number; username: string }>;
  res.json({
    users: users.map((user) => ({
      ...user,
      online: (connectedUsers.get(user.id)?.size ?? 0) > 0,
    })),
  });
});

app.get("/api/chat/messages", requireAuth, (_req, res) => {
  const messages = db
    .prepare(
      `SELECT m.id, m.body, m.created_at AS createdAt, u.id AS userId, u.username
       FROM messages m JOIN users u ON u.id = m.user_id
       WHERE u.banned = 0 ORDER BY m.id DESC LIMIT 100`,
    )
    .all()
    .reverse();
  res.json({ messages });
});

app.get("/api/admin/overview", requireAuth, requireAdmin, (_req, res) => {
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) AS users,
        SUM(CASE WHEN created_at >= date('now') THEN 1 ELSE 0 END) AS joinedToday,
        SUM(CASE WHEN banned = 1 THEN 1 ELSE 0 END) AS banned
       FROM users`,
    )
    .get() as { users: number; joinedToday: number; banned: number };
  const messageCount = (db.prepare("SELECT COUNT(*) AS count FROM messages").get() as { count: number }).count;
  const online = [...connectedUsers.entries()].filter(([, sockets]) => sockets.size > 0).length;
  res.json({ ...counts, messages: messageCount, online });
});

app.get("/api/admin/users", requireAuth, requireAdmin, (_req, res) => {
  const users = db
    .prepare(
      "SELECT id, username, role, banned, created_at, last_active FROM users ORDER BY created_at DESC",
    )
    .all() as Array<UserRecord>;
  res.json({
    users: users.map((user) => ({
      ...publicUser(user),
      banned: Boolean(user.banned),
      online: (connectedUsers.get(user.id)?.size ?? 0) > 0,
    })),
  });
});

app.patch("/api/admin/users/:id/ban", requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const userId = Number(req.params.id);
  const { banned } = req.body as { banned?: unknown };
  if (!Number.isSafeInteger(userId) || typeof banned !== "boolean") {
    res.status(400).json({ error: "Invalid account update." });
    return;
  }
  if (userId === req.user!.id && banned) {
    res.status(400).json({ error: "You cannot ban your own administrator account." });
    return;
  }
  const result = db.prepare("UPDATE users SET banned = ? WHERE id = ?").run(Number(banned), userId);
  if (!result.changes) {
    res.status(404).json({ error: "User not found." });
    return;
  }
  if (banned) {
    const sockets = connectedUsers.get(userId);
    sockets?.forEach((socket) => socket.close(4003, "Account banned"));
  }
  res.json({ ok: true });
});

function sendToAll(payload: unknown): void {
  const data = JSON.stringify(payload);
  websocketServer.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) client.send(data);
  });
}

function broadcastPresence(): void {
  const users = db
    .prepare("SELECT id, username FROM users WHERE banned = 0 ORDER BY username COLLATE NOCASE")
    .all() as Array<{ id: number; username: string }>;
  sendToAll({
    type: "presence",
    users: users.map((user) => ({
      ...user,
      online: (connectedUsers.get(user.id)?.size ?? 0) > 0,
    })),
  });
}

server.on("upgrade", (req, socket, head) => {
  const origin = req.headers.origin;
  let originHost: string | undefined;
  try {
    originHost = origin ? new URL(origin).host : undefined;
  } catch {
    socket.destroy();
    return;
  }
  if (originHost && originHost !== req.headers.host) {
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }
  if (new URL(req.url ?? "/", "http://localhost").pathname !== "/ws/chat") {
    socket.destroy();
    return;
  }
  sessionMiddleware(req as express.Request, {} as express.Response, (error) => {
    if (error) {
      socket.destroy();
      return;
    }
    const sessionUserId = (req as express.Request & { session?: session.Session & { userId?: number } })
      .session?.userId;
    const user = sessionUserId ? findUserById(sessionUserId) : undefined;
    if (!user || user.banned) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    websocketServer.handleUpgrade(req, socket, head, (client) => {
      (client as WebSocket & { fannyUser?: UserRecord }).fannyUser = user;
      websocketServer.emit("connection", client, req);
    });
  });
});

websocketServer.on("connection", (socket) => {
  const user = (socket as WebSocket & { fannyUser?: UserRecord }).fannyUser;
  if (!user) {
    socket.close(1011, "Session unavailable");
    return;
  }
  const sockets = connectedUsers.get(user.id) ?? new Set<WebSocket>();
  sockets.add(socket);
  connectedUsers.set(user.id, sockets);
  userSockets.set(socket, user.id);
  broadcastPresence();

  socket.on("message", (raw) => {
    let input: { type?: unknown; body?: unknown };
    try {
      input = JSON.parse(raw.toString()) as { type?: unknown; body?: unknown };
    } catch {
      socket.send(JSON.stringify({ type: "error", error: "Message format was not valid." }));
      return;
    }
    if (input.type !== "message" || typeof input.body !== "string") {
      socket.send(JSON.stringify({ type: "error", error: "Unsupported chat event." }));
      return;
    }
    const body = input.body.trim();
    if (!body || body.length > 1000) {
      socket.send(JSON.stringify({ type: "error", error: "Messages must be 1–1000 characters." }));
      return;
    }
    const activeUser = findUserById(user.id);
    if (!activeUser || activeUser.banned) {
      socket.close(4003, "Account unavailable");
      return;
    }
    const result = db.prepare("INSERT INTO messages (user_id, body) VALUES (?, ?)").run(user.id, body);
    const message = db
      .prepare(
        `SELECT m.id, m.body, m.created_at AS createdAt, u.id AS userId, u.username
         FROM messages m JOIN users u ON u.id = m.user_id WHERE m.id = ?`,
      )
      .get(result.lastInsertRowid);
    sendToAll({ type: "message", message });
  });

  socket.on("close", () => {
    userSockets.delete(socket);
    const active = connectedUsers.get(user.id);
    active?.delete(socket);
    if (active?.size === 0) connectedUsers.delete(user.id);
    broadcastPresence();
  });
});

app.use(express.static(resolve("dist")));
app.get("/{*path}", (_req, res, next) => {
  res.sendFile(resolve("dist/index.html"), (error) => {
    if (error) next(error);
  });
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Fanny server listening on http://127.0.0.1:${port}`);
});
