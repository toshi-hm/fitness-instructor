import type { LoginInput } from "../shared/schema.ts";
import { type Env, HttpError } from "./env.ts";

interface AuthResponse {
  id?: string;
  access_token?: string;
  factors?: { id: string; factor_type: string; status: string }[];
}

/**
 * housekeeper（Supabase Auth）のアカウントで本人確認する。
 * 2 段階認証が有効なのにコードが無ければ "mfa" を返す。本人でなければ例外。
 */
export const verifyOwner = async (env: Env, input: LoginInput): Promise<"ok" | "mfa"> => {
  const { HOUSEKEEPER_API_URL, HOUSEKEEPER_PUBLISHABLE_KEY: apikey, HOUSEKEEPER_USER_ID } = env;
  if (!HOUSEKEEPER_API_URL || !apikey || !HOUSEKEEPER_USER_ID) {
    throw new HttpError(503, "housekeeper のログイン設定がありません");
  }
  const call = async (path: string, body?: object, token?: string) => {
    const res = await fetch(new URL(`/auth/v1/${path}`, HOUSEKEEPER_API_URL).href, {
      method: body ? "POST" : "GET",
      headers: {
        apikey,
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(8000),
    }).catch((error: unknown) => {
      console.error("[owner]", error);
      throw new HttpError(502, "housekeeper に接続できませんでした");
    });
    if (res.status === 429) {
      throw new HttpError(429, "試行回数が多すぎます。しばらく待ってからお試しください");
    }
    if (res.status >= 500) throw new HttpError(502, "housekeeper に接続できませんでした");
    return { ok: res.ok, body: (await res.json().catch(() => ({}))) as AuthResponse };
  };

  const rejected = new HttpError(401, "メールアドレスかパスワードが違います");
  const session = await call("token?grant_type=password", {
    email: input.email,
    password: input.password,
  });
  const token = session.body.access_token;
  if (!session.ok || !token) throw rejected;
  try {
    const user = await call("user", undefined, token);
    // 世帯の他のメンバーには健康データを見せない
    if (!user.ok || user.body.id !== HOUSEKEEPER_USER_ID) throw rejected;
    const factors = (user.body.factors ?? []).filter((f) => f.status === "verified");
    if (factors.length === 0) return "ok";
    if (!input.code) return "mfa";
    const totp = factors.find((f) => f.factor_type === "totp");
    if (!totp) throw new HttpError(401, "この 2 段階認証には対応していません");
    const challenge = await call(`factors/${totp.id}/challenge`, {}, token);
    const verified =
      challenge.ok &&
      (await call(
        `factors/${totp.id}/verify`,
        { challenge_id: challenge.body.id, code: input.code },
        token,
      ));
    if (!verified || !verified.ok) throw new HttpError(401, "確認コードが違います");
    return "ok";
  } finally {
    // 確認にだけ使ったセッションを housekeeper に残さない。失敗しても 1 時間で切れる
    await call("logout?scope=local", {}, token).catch(() => undefined);
  }
};
