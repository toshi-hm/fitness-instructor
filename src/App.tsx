import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { ApiError, GOOGLE_RESULT, useAction, useGoogle } from "./api.ts";
import { Records } from "./Records.tsx";
import { Settings } from "./Settings.tsx";
import { Today } from "./Today.tsx";

const TABS = [
  { id: "today", label: "今日", view: Today },
  { id: "records", label: "記録", view: Records },
  { id: "settings", label: "設定", view: Settings },
] as const;

const Login = () => {
  const client = useQueryClient();
  const login = useAction("login");
  const [needsCode, setNeedsCode] = useState(false);
  return (
    <main className="mx-auto max-w-sm px-4 pt-24">
      <h1 className="text-2xl font-bold">fitness-instructor</h1>
      <form
        className="mt-6 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const code = form.get("code");
          login.mutate(
            {
              email: String(form.get("email")),
              password: String(form.get("password")),
              ...(code ? { code: String(code) } : {}),
            },
            {
              onSuccess: ({ mfa }) => (mfa ? setNeedsCode(true) : void client.resetQueries()),
            },
          );
        }}
      >
        <p className="text-sm text-sub">housekeeper と同じアカウントでログインします。</p>
        <label className="grid gap-1 text-sm">
          メールアドレス
          <input className="field" name="email" type="email" autoComplete="username" required />
        </label>
        <label className="grid gap-1 text-sm">
          パスワード
          <input
            className="field"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        {needsCode && (
          <label className="grid gap-1 text-sm">
            認証アプリの確認コード（6 桁）
            <input
              className="field"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              required
              autoFocus
            />
          </label>
        )}
        {login.error && (
          <p role="alert" className="text-sm text-alert">
            {login.error.message}
          </p>
        )}
        <button className="btn-primary" disabled={login.isPending}>
          ログイン
        </button>
      </form>
    </main>
  );
};

export const App = () => {
  // OAuth から戻ったときは結果を見せるため設定を開く
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>(GOOGLE_RESULT ? "settings" : "today");
  // ログイン状態の確認も兼ねる
  const session = useGoogle();
  if (session.error instanceof ApiError && session.error.status === 401) return <Login />;
  const View = TABS.find((t) => t.id === tab)?.view ?? Today;
  return (
    <>
      <main className="mx-auto max-w-xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28">
        <View />
      </main>
      <nav className="fixed inset-x-0 bottom-0 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-xl grid-cols-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`min-h-14 text-sm font-semibold ${t.id === tab ? "text-accent underline decoration-2 underline-offset-8" : "text-sub"}`}
              aria-current={t.id === tab ? "page" : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
};
