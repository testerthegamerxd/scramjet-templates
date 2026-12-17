import type { Request } from "express";
import type { UserRecord } from "./db.js";

declare module "express-session" {
  interface SessionData {
    userId?: number;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: UserRecord;
}
