import { useState } from "react";

import type { MyMenu, MyMenuInput } from "../shared/schema.ts";
import { useAction, useMyMenus } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { showToast } from "./toast.ts";
import { Modal } from "./ui.tsx";

export const MyMenus = ({
  open,
  busy,
  done,
  onPick,
}: {
  open: boolean;
  busy: boolean;
  done: boolean;
  onPick: (menu: MyMenuInput) => void;
}) => {
  const menus = useMyMenus(open);
  const rename = useAction("renameMyMenu");
  const remove = useAction("deleteMyMenu");
  const [editing, setEditing] = useState<MyMenu | null>(null);
  const close = () => {
    setEditing(null);
    rename.reset();
    remove.reset();
  };
  const pending = busy || rename.isPending || remove.isPending;
  if (!menus.data?.length && !menus.error) return null;
  return (
    <section className="grid gap-2" aria-label="マイメニュー">
      <h3 className="text-xs text-sub">
        マイメニュー（押すと、そのまま{done ? "記録します" : "予定に入ります"}）
      </h3>
      <ErrorText error={menus.error} />
      {menus.error && (
        <button className="btn" disabled={menus.isFetching} onClick={() => void menus.refetch()}>
          読み直す
        </button>
      )}
      {menus.data?.map((menu) => (
        <div key={menu.id} className="flex items-center gap-2">
          <button
            type="button"
            className="btn grid h-auto min-h-12 min-w-0 flex-1 justify-items-start py-2 text-left"
            disabled={pending || menus.isError}
            onClick={() =>
              onPick({
                title: menu.title,
                minutes: menu.minutes,
                kcal: menu.kcal,
                exercises: menu.exercises,
              })
            }
          >
            <span className="flex w-full items-center gap-2">
              <span className="truncate font-bold">{menu.title}</span>
              <span className="ml-auto shrink-0 text-xs text-sub">{menu.minutes}分</span>
            </span>
            <span className="w-full truncate text-xs text-sub">
              {menu.exercises.map((e) => e.name).join("・")}
            </span>
          </button>
          <button
            type="button"
            className="btn shrink-0"
            aria-label={`${menu.title}を編集`}
            disabled={pending}
            onClick={() => setEditing(menu)}
          >
            編集
          </button>
        </div>
      ))}
      <Modal title="マイメニューを編集" open={editing !== null} onClose={close}>
        {editing && (
          <form
            key={editing.id}
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              rename.mutate(
                { id: editing.id, title: String(new FormData(e.currentTarget).get("title")) },
                {
                  onSuccess: () => {
                    close();
                    showToast("名前を変えました");
                  },
                },
              );
            }}
          >
            <label className="grid gap-2 text-xs text-sub">
              名前
              <input
                className="field text-ink"
                name="title"
                defaultValue={editing.title}
                required
                maxLength={100}
              />
            </label>
            <button className="btn-primary" disabled={pending}>
              名前を変える
            </button>
            <button
              type="button"
              className="btn text-alert"
              disabled={pending}
              onClick={() =>
                remove.mutate(editing.id, {
                  onSuccess: () => {
                    close();
                    showToast("マイメニューを削除しました");
                  },
                })
              }
            >
              削除する
            </button>
            <ErrorText error={rename.error ?? remove.error} />
          </form>
        )}
      </Modal>
    </section>
  );
};
