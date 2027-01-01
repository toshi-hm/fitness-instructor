import { useState } from "react";

import type { MyMenu, MyMenuInput } from "../shared/schema.ts";
import { useAction, useMyMenus } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { ExerciseRows } from "./ExerciseRows.tsx";
import { readExercises } from "./exercises.ts";
import { ICON } from "./icons.ts";
import { showToast } from "./toast.ts";
import { Amount, Icon, Modal, Stat } from "./ui.tsx";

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
  const add = useAction("addMyMenu");
  const patch = useAction("patchMyMenu");
  const remove = useAction("deleteMyMenu");
  const [editing, setEditing] = useState<MyMenu | "new" | null>(null);
  const [missing, setMissing] = useState(false);
  const saved = editing === "new" ? null : editing;
  const close = () => {
    setEditing(null);
    setMissing(false);
    add.reset();
    patch.reset();
    remove.reset();
  };
  const pending = busy || add.isPending || patch.isPending || remove.isPending;
  const finish = (message: string) => {
    close();
    showToast(message);
  };
  const submit = (form: FormData) => {
    const exercises = readExercises(form);
    // 種目なしで保存済みのものは、種目なしのまま名前や時間を直せる
    const empty = exercises.length === 0;
    setMissing(empty && saved?.exercises.length !== 0);
    if (empty && saved?.exercises.length !== 0) return;
    const input = {
      title: String(form.get("title")),
      minutes: Number(form.get("minutes")),
      kcal: form.get("kcal") ? Number(form.get("kcal")) : null,
    };
    const onSuccess = () => finish("マイメニューを保存しました");
    if (saved)
      patch.mutate({ id: saved.id, ...input, ...(!empty && { exercises }) }, { onSuccess });
    else add.mutate({ ...input, exercises }, { onSuccess });
  };
  return (
    <section className="grid gap-2" aria-label="マイメニュー">
      <h3 className="with-icon justify-start text-note text-sub">
        <Icon small path={ICON.save} />
        <span>
          マイメニュー
          {menus.data?.length
            ? `（押すと、そのまま${done ? "記録します" : "予定に入ります"}）`
            : "（よくやる運動を、種目を選んで作れます）"}
        </span>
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
            className="btn grid h-auto min-h-12 min-w-0 flex-1 justify-items-start py-2 text-left @max-[20rem]:rounded-3xl"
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
            <span className="flex w-full items-center gap-2 @max-[20rem]:flex-wrap">
              <span className="truncate font-bold">{menu.title}</span>
              <span className="ml-auto shrink-0">
                <Stat icon={ICON.time} label="時間">
                  <Amount value={menu.minutes} unit="分" />
                </Stat>
              </span>
            </span>
            <span className="w-full truncate text-note font-normal text-sub">
              {menu.exercises.map((e) => e.name).join("・")}
            </span>
          </button>
          <button
            type="button"
            className="btn-icon"
            aria-label={`${menu.title}を編集`}
            disabled={pending}
            onClick={() => setEditing(menu)}
          >
            <Icon path={ICON.edit} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn with-icon"
        disabled={pending}
        onClick={() => setEditing("new")}
      >
        <Icon small path={ICON.add} />
        マイメニューを作る
      </button>
      <Modal
        title={saved ? "マイメニューを編集" : "マイメニューを作る"}
        open={editing !== null}
        onClose={close}
      >
        {editing && (
          <form
            key={saved?.id}
            className="grid grid-cols-2 gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit(new FormData(e.currentTarget));
            }}
          >
            <label className="col-span-2 grid gap-2 text-xs text-sub">
              名前
              <input
                className="field text-ink"
                name="title"
                defaultValue={saved?.title}
                required
                maxLength={100}
              />
            </label>
            <label className="grid gap-2 text-xs text-sub">
              分
              <input
                className="field text-ink"
                name="minutes"
                type="number"
                inputMode="numeric"
                min="1"
                max="600"
                required
                defaultValue={saved?.minutes ?? 30}
              />
            </label>
            <label className="grid gap-2 text-xs text-sub">
              消費 kcal（任意）
              <input
                className="field text-ink"
                name="kcal"
                type="number"
                inputMode="numeric"
                min="0"
                max="5000"
                defaultValue={saved?.kcal ?? ""}
              />
            </label>
            <div className="col-span-2 grid gap-2">
              <p className="text-xs text-sub">種目（選ぶと、その種目に合う欄が出ます）</p>
              <ExerciseRows initial={saved?.exercises} sortable />
            </div>
            <div className="col-span-2 grid gap-2">
              <ErrorText
                error={missing ? new Error("種目を選んでください") : (add.error ?? patch.error)}
              />
              <button className="btn-primary" disabled={pending}>
                保存する
              </button>
              {saved && (
                <>
                  <button
                    type="button"
                    className="btn with-icon text-alert"
                    disabled={pending}
                    onClick={() =>
                      remove.mutate(saved.id, {
                        onSuccess: () => finish("マイメニューを削除しました"),
                      })
                    }
                  >
                    <Icon small path={ICON.remove} />
                    削除する
                  </button>
                  <ErrorText error={remove.error} />
                </>
              )}
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
};
