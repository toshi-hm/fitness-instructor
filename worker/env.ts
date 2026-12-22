import type { D1Database } from "@cloudflare/workers-types";

export interface Env {
  DB: D1Database;
  /** ログイン状態を保つ cookie の鍵。変えると全端末がログアウトする */
  APP_TOKEN?: string;
  MUSE_TOKEN?: string;
  /** iPhone のショートカット用。ヘルスケアの記録だけができる */
  HEALTH_TOKEN?: string;
  HOUSEKEEPER_API_URL?: string;
  HOUSEKEEPER_TOKEN?: string;
  HOUSEKEEPER_PUBLISHABLE_KEY?: string;
  HOUSEKEEPER_USER_ID?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
