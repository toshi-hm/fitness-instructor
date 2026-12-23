import { useQueryClient } from "@tanstack/react-query";

import { GOOGLE_RESULT, today, useAction, useDays, useGoogle } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { GoalsForm } from "./Goals.tsx";
import { markUnsaved } from "./swipe.ts";

const Profile = () => {
  const { data, error } = useDays(today());
  const save = useAction("putProfile");
  return (
    <section className="panel grid content-start gap-4">
      <h2 className="font-bold">プロフィール</h2>
      <ErrorText error={error} />
      {data && !data.stored && (
        <form
          className="grid gap-2"
          onChange={markUnsaved}
          onSubmit={(e) => {
            e.preventDefault();
            const target = e.currentTarget;
            save.mutate(String(new FormData(target).get("profile")), {
              onSuccess: () => delete target.dataset.unsaved,
            });
          }}
        >
          <label className="grid gap-2 text-sm text-sub">
            目標・けがや持病・使える器具・運動できる曜日など。Muse が提案の前に読みます。
            <textarea
              key={data.profile}
              className="field text-ink"
              name="profile"
              rows={6}
              maxLength={4000}
              defaultValue={data.profile}
            />
          </label>
          <button className="btn" disabled={save.isPending}>
            プロフィールを保存
          </button>
          <p role="status" className="text-sm text-sub">
            {save.isSuccess && "保存しました"}
          </p>
          <ErrorText error={save.error} />
        </form>
      )}
    </section>
  );
};

const Google = () => {
  const client = useQueryClient();
  const { data } = useGoogle();
  const disconnect = useAction("disconnectGoogle");
  return (
    <section className="panel grid content-start gap-4">
      <h2 className="font-bold">Google カレンダー</h2>
      {GOOGLE_RESULT === "error" && !data?.connected && (
        <p role="alert" className="text-sm text-alert">
          接続できませんでした。カレンダーの権限にチェックを入れて、もう一度お試しください。
        </p>
      )}
      <p className="text-sm text-sub">
        {data?.connected
          ? "接続済みです。予定した運動がメインのカレンダーに入ります。"
          : "接続すると、予定した運動がメインのカレンダーに入ります。"}
      </p>
      <a className="btn text-center" href="/api/google/start">
        {data?.connected ? "接続し直す" : "接続する"}
      </a>
      {data?.connected && (
        <button
          className="btn"
          disabled={disconnect.isPending}
          onClick={() =>
            disconnect.mutate(undefined, { onSuccess: () => client.invalidateQueries() })
          }
        >
          接続を解除（登録済みの予定は Google に残ります）
        </button>
      )}
      <ErrorText error={disconnect.error} />
    </section>
  );
};

export const Settings = () => {
  const client = useQueryClient();
  const logout = useAction("logout");
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
      <GoalsForm />
      <Profile />
      <Google />
      <section className="panel grid content-start gap-4">
        <h2 className="font-bold">Muse</h2>
        <p className="text-sm text-sub">
          Muse で「カスタムコネクタを作って」と頼み、下のガイドの URL を渡してください。トークン
          （MUSE_TOKEN）は、チャット欄ではなく Muse の認証情報の入力欄に入れます。
        </p>
        <code className="field break-all select-all">{`${location.origin}/muse-guide.md`}</code>
      </section>
      <button
        className="btn"
        onClick={() => logout.mutate(undefined, { onSuccess: () => client.resetQueries() })}
      >
        ログアウト
      </button>
      <ErrorText error={logout.error} />
    </div>
  );
};
