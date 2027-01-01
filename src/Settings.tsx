import { useQueryClient } from "@tanstack/react-query";

import { GOOGLE_RESULT, today, useAction, useDays, useGoogle } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { ExportTile } from "./ExportTile.tsx";
import { GoalsForm } from "./Goals.tsx";
import { ICON } from "./icons.ts";
import { markUnsaved } from "./swipe.ts";
import { Icon, Tile } from "./ui.tsx";

const Profile = () => {
  const { data, error } = useDays(today());
  const save = useAction("putProfile");
  return (
    <Tile
      title="プロフィール"
      icon={ICON.person}
      summary={
        <span className="line-clamp-2 text-body text-sub">
          {data?.profile || "まだ書いていません"}
        </span>
      }
    >
      <ErrorText error={error} />
      {data && !data.stored && (
        <form
          className="grid gap-2"
          onChange={markUnsaved}
          onSubmit={(e) => {
            e.preventDefault();
            const target = e.currentTarget;
            // 保存後の読み直しでフォームが作り直されても閉じられるよう、先に控える
            const dialog = target.closest("dialog");
            save.mutate(String(new FormData(target).get("profile")), {
              onSuccess: () => {
                delete target.dataset.unsaved;
                dialog?.close();
              },
            });
          }}
        >
          <label className="grid gap-2 text-body text-sub">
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
          <ErrorText error={save.error} />
        </form>
      )}
    </Tile>
  );
};

const Google = () => {
  const client = useQueryClient();
  const { data } = useGoogle();
  const disconnect = useAction("disconnectGoogle");
  return (
    <Tile
      title="Google カレンダー"
      icon={ICON.today}
      summary={
        GOOGLE_RESULT === "error" && !data?.connected ? (
          <span role="alert" className="text-sm text-alert">
            接続できませんでした。カレンダーの権限にチェックを入れて、もう一度お試しください。
          </span>
        ) : (
          <span
            className={`with-icon justify-start text-sm ${data?.connected ? "text-accent" : "text-sub"}`}
          >
            {data?.connected && <Icon small path={ICON.check} />}
            {data ? (data.connected ? "接続済み" : "未接続") : "確認中"}
          </span>
        )
      }
    >
      <p className="text-body text-sub">
        {data?.connected
          ? "接続済みです。予定した運動がメインのカレンダーに入ります。"
          : "接続すると、予定した運動がメインのカレンダーに入ります。"}
      </p>
      <a className="btn text-center" href="/api/google/start">
        {data?.connected ? "接続し直す" : "接続する"}
      </a>
      {data?.connected && (
        <div className="grid gap-2">
          <button
            className="btn"
            disabled={disconnect.isPending}
            onClick={() =>
              disconnect.mutate(undefined, { onSuccess: () => client.invalidateQueries() })
            }
          >
            接続を解除
          </button>
          <p className="text-note text-sub">解除しても、登録済みの予定は Google に残ります。</p>
        </div>
      )}
      <ErrorText error={disconnect.error} />
    </Tile>
  );
};

export const Settings = () => {
  const client = useQueryClient();
  const logout = useAction("logout");
  return (
    <div className="grid content-start gap-4 md:grid-cols-2">
      <GoalsForm />
      <Profile />
      <Google />
      <ExportTile />
      <Tile
        title="Muse"
        icon={ICON.chat}
        summary={<span className="text-sm text-sub">つなぐときに渡すガイドの URL</span>}
      >
        <p className="text-body text-sub">
          Muse で「カスタムコネクタを作って」と頼み、下のガイドの URL を渡してください。トークン
          （MUSE_TOKEN）は、チャット欄ではなく Muse の認証情報の入力欄に入れます。
        </p>
        <code className="field break-all select-all">{`${location.origin}/muse-guide.md`}</code>
      </Tile>
      <button
        className="btn with-icon"
        onClick={() => logout.mutate(undefined, { onSuccess: () => client.resetQueries() })}
      >
        <Icon small path={ICON.logout} />
        ログアウト
      </button>
      <ErrorText error={logout.error} />
    </div>
  );
};
