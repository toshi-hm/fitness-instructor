import { type Env, HttpError } from "./env.ts";

export type Role = "app" | "agent" | "health";

const COOKIE = "__Host-session";
const MIN_TOKEN_LENGTH = 32;

const sha256 = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
};

/** 短い・未設定のトークンでは誰も認証しない。 */
const usable = (secret: string | undefined): string | null =>
  secret && secret.length >= MIN_TOKEN_LENGTH ? secret : null;

/** ハッシュ同士を比べるので、比較時間からトークンは推測できない。 */
const matches = async (given: string, secret: string | null): Promise<boolean> =>
  secret !== null && (await sha256(given)) === (await sha256(secret));

export const readCookie = (req: Request, name: string): string | null =>
  req.headers
    .get("Cookie")
    ?.split("; ")
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1) ?? null;

const sessionValue = async (env: Env): Promise<string | null> => {
  const token = usable(env.APP_TOKEN);
  return token && sha256(`session:${token}`);
};

/** 本人確認が済んだ相手に渡す cookie */
export const createSession = async (env: Env): Promise<string> => {
  const value = await sessionValue(env);
  if (!value) throw new HttpError(503, "APP_TOKEN is not configured");
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`;
};

export const LOGOUT_COOKIE = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export const authenticate = async (req: Request, env: Env): Promise<Role | null> => {
  const bearer = /^Bearer +(\S+)$/i.exec(req.headers.get("Authorization") ?? "")?.[1];
  if (bearer) {
    if (await matches(bearer, usable(env.MUSE_TOKEN))) return "agent";
    return (await matches(bearer, usable(env.HEALTH_TOKEN))) ? "health" : null;
  }
  const cookie = readCookie(req, COOKIE);
  return cookie && (await matches(cookie, await sessionValue(env))) ? "app" : null;
};
