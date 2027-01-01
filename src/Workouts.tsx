import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { EVENT_COLORS } from "../shared/colors.ts";
import type { Exercise, NewWorkout, Workout } from "../shared/schema.ts";
import { ApiError, today, useAction, useHistory } from "./api.ts";
import { retitle } from "./distance.ts";
import { ErrorText } from "./ErrorText.tsx";
import { ExerciseRows } from "./ExerciseRows.tsx";
import { canEditPlan, describe, EFFORTS, readExercises } from "./exercises.ts";
import { ExerciseName } from "./HowTo.tsx";
import { ICON } from "./icons.ts";
import { clearSessionProgress, hasSessionProgress } from "./leftover.ts";
import { BODYWEIGHT_MENUS, type Menu, MENU_SECTIONS, recommendMenu } from "./menus.ts";
import { MyMenus } from "./MyMenus.tsx";
import { usePrefs } from "./prefs.ts";
import { progressMenu } from "./progressMenu.ts";
import { EffortChoice, Session } from "./Session.tsx";
import { shortenMenu } from "./shorten.ts";
import { showToast } from "./toast.ts";
import { Accordion, Amount, Icon, Modal, Segmented, Stat } from "./ui.tsx";
import { WeekPlan } from "./WeekPlan.tsx";

const STATUS = {
  proposed: "Muse の提案",
  planned: "予定",
  done: "実施済み",
  skipped: "見送り",
} as const;

const COLOR_LABELS: Record<(typeof EVENT_COLORS)[number], string> = {
  lavender: "ラベンダー",
  sage: "セージ（薄緑）",
  grape: "ブドウ（紫）",
  flamingo: "フラミンゴ（ピンク）",
  banana: "バナナ（黄）",
  tangerine: "ミカン（オレンジ）",
  peacock: "ピーコック（水色）",
  graphite: "グラファイト（灰）",
  blueberry: "ブルーベリー（青）",
  basil: "バジル（緑）",
  tomato: "トマト（赤）",
};
const REMINDERS = [
  ["none", "通知しない"],
  ["0", "開始時刻"],
  ["10", "10分前"],
  ["30", "30分前"],
  ["60", "1時間前"],
  ["1440", "1日前"],
] as const;

const STATUS_ICON = {
  proposed: ICON.chat,
  planned: ICON.today,
  done: ICON.check,
  skipped: ICON.skip,
} as const;

/** 同じ内容でもう 1 件作るときに引き継ぐもの */
const copyOf = ({ title, minutes, kcal, exercises }: Workout) => ({
  title,
  minutes,
  kcal,
  exercises,
});

/** 一覧の 1 行。押すと種目や操作が開く。only はその日の運動が 1 つだけのとき */
export const WorkoutRow = ({ workout: w, only }: { workout: Workout; only: boolean }) => {
  const client = useQueryClient();
  const schedule = useAction("schedule");
  const edit = useAction("putExercises");
  const patch = useAction("patchWorkout");
  const remove = useAction("deleteWorkout");
  const add = useAction("addWorkout");
  const saveMenu = useAction("addMyMenu");
  const [dialog, setDialog] = useState<
    "detail" | "schedule" | "exercises" | "result" | "delete" | null
  >(null);
  const close = () => setDialog(null);
  const [running, setRunning] = useState(false);
  const [saved, setSaved] = useState(() => hasSessionProgress(w.id));
  const open = w.status === "proposed" || w.status === "planned";
  const editable = canEditPlan(w, saved);
  const busy =
    schedule.isPending ||
    edit.isPending ||
    patch.isPending ||
    remove.isPending ||
    saveMenu.isPending;
  const startable = open && w.exercises.length > 0 && (saved || w.date <= today());

  const start = () => {
    close();
    // 提案のままだと、運動中の Muse の再提案で消えることがある
    if (w.status === "planned") setRunning(true);
    else patch.mutate({ id: w.id, status: "planned" }, { onSuccess: () => setRunning(true) });
  };

  const scheduled = w.status === "planned" && w.start_time !== null;
  const again = (date: string, status: "planned" | "done") =>
    add.mutate(
      { ...copyOf(w), date, status },
      {
        onSuccess: ({ id }) => {
          close();
          showToast(status === "done" ? "もう1回分を記録しました" : "今日の予定に入れました", {
            label: "取り消す",
            run: () => remove.mutateAsync(id),
          });
        },
      },
    );
  const toPlan = {
    label: "予定に戻す",
    run: () => patch.mutateAsync({ id: w.id, status: "planned" }),
  };

  /** 別のタブで始めた途中の記録があれば、詳細に戻して再開を案内する */
  const ifNotStarted = (run: () => void) => {
    const started = hasSessionProgress(w.id);
    setSaved(started);
    if (started) setDialog("detail");
    else run();
  };
  const saveExercises = (exercises: Exercise[]) =>
    edit.mutate(
      {
        id: w.id,
        exercises,
        // カレンダーだけ失敗したあとは、題名が保存済みで変わらないので、前に送った題名をもう一度送る
        title:
          retitle(w.title, w.exercises, exercises) ??
          (edit.data?.calendar === "error" ? edit.variables?.title : undefined),
      },
      {
        onSuccess: ({ calendar }) => {
          // カレンダーだけ失敗したら、シートを開いたままにして入力を残す
          if (calendar === "error") return;
          close();
          showToast("種目を直しました");
        },
        onError: (e) => {
          if (e instanceof ApiError && e.status === 409) setDialog("detail");
        },
      },
    );
  const syncError = editable && edit.data?.calendar === "error" && (
    <p role="alert" className="text-sm text-alert">
      種目は保存しましたが、Google
      カレンダーの説明は更新できませんでした。「種目を直す」からもう一度保存してください。
    </p>
  );

  const calendarError = schedule.data?.calendar === "error" && (
    <p role="alert" className="text-sm text-alert">
      予定は保存しましたが、Google カレンダーには登録できませんでした。もう一度お試しください。
    </p>
  );

  const error =
    schedule.error ?? edit.error ?? patch.error ?? remove.error ?? add.error ?? saveMenu.error;
  const meta = (
    <span className="flex flex-wrap items-center gap-x-4 text-sm short:leading-tight">
      {w.start_time && (
        <span className="num font-bold">
          {w.start_time}
          <span className="sr-only">から</span>
        </span>
      )}
      <Stat icon={ICON.time} label="時間">
        <Amount value={w.minutes} unit="分" />
      </Stat>
      {w.kcal !== null && (
        <Stat icon={ICON.burn} label="消費">
          <span className="text-unit text-sub">約</span>
          <Amount value={w.kcal} unit="kcal" />
        </Stat>
      )}
      {w.on_calendar && (
        <span className="with-icon text-note text-sub">
          <Icon small path={ICON.today} />
          <span>
            <span className="sr-only">カレンダー</span>登録済み
          </span>
        </span>
      )}
    </span>
  );
  const main = startable
    ? { label: saved ? "再開する" : "はじめる", run: start }
    : w.status === "proposed" || (open && w.date > today())
      ? { label: scheduled ? "日時を変える" : "日時を決める", run: () => setDialog("schedule") }
      : open && { label: "実施した", run: () => setDialog("result") };

  // 途中から再開するときは、はじめからと見分けられるように文字を残す
  const iconOnly = startable && !saved;
  // 予定と実施済みは、アイコンとボタンで見分けられる
  const labeled = w.status === "proposed" || w.status === "skipped";

  return (
    <article aria-label={w.title} className={`py-2 ${w.status === "skipped" ? "text-sub" : ""}`}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="grid min-h-12 min-w-0 flex-1 text-left"
          onClick={() => setDialog("detail")}
        >
          <span className="flex min-w-0 items-center gap-2">
            <span
              className={`with-icon min-h-6 min-w-6 shrink-0 rounded-full text-xs font-semibold ${w.status === "done" ? "bg-accent text-on-accent" : "bg-soft"} ${labeled ? "px-2" : ""}`}
            >
              <Icon small path={STATUS_ICON[w.status]} />
              <span className={labeled ? "" : "sr-only"}>{STATUS[w.status]}</span>
            </span>
            <span className="truncate font-bold">{w.title}</span>
          </span>
          {meta}
          <span
            className={`text-note text-sub short:leading-tight lg:line-clamp-none ${only ? "line-clamp-3 short:line-clamp-1" : "line-clamp-1"}`}
          >
            {w.exercises.map((e) => `${e.name} ${describe(e)}`).join("、")}
          </span>
        </button>
        {main && (
          <button
            className={`with-icon shrink-0 ${startable ? "btn-primary" : "btn"} ${iconOnly ? "size-12 px-0" : ""}`}
            disabled={busy}
            onClick={main.run}
          >
            {startable && <Icon path={ICON.play} small={!iconOnly} />}
            <span className={iconOnly ? "sr-only" : ""}>{main.label}</span>
          </button>
        )}
      </div>
      {dialog === null && calendarError}
      {dialog === null && syncError}
      {dialog === null && <ErrorText error={error} />}

      <Modal
        title={w.title}
        open={dialog === "detail"}
        onClose={() => {
          // 種目を直せなかった理由は、最新の状態と一緒に一度見せれば足りる
          if (edit.isError) edit.reset();
          if (saveMenu.isError) saveMenu.reset();
          close();
        }}
      >
        <div className="grid gap-2">
          <p className="with-icon justify-start text-sm font-semibold text-accent">
            <Icon small path={STATUS_ICON[w.status]} />
            {STATUS[w.status]}
          </p>
          {meta}
        </div>
        {w.exercises.length > 0 && (
          <ul className="grid gap-x-4 text-sm md:grid-cols-2">
            {w.exercises.map((e, i) => (
              <li key={i}>
                <ExerciseName name={e.name} /> <span className="text-sub">{describe(e)}</span>
              </li>
            ))}
          </ul>
        )}
        {w.reason && (
          <Accordion title="Muse がすすめる理由">
            <p className="text-body text-sub">{w.reason}</p>
          </Accordion>
        )}
        {!open && (w.effort || w.note) && (
          <p className="text-sm">
            {[w.effort && EFFORTS[w.effort - 1], w.note].filter(Boolean).join("・")}
          </p>
        )}
        {startable && saved && (
          <p role="status" className="text-sm">
            途中の記録があるため、種目は直せません。「運動を再開する」から続けてください。
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {startable && (
            <button className="btn-primary with-icon col-span-2" disabled={busy} onClick={start}>
              <Icon small path={ICON.play} />
              {saved ? "運動を再開する" : "運動をはじめる"}
            </button>
          )}
          {editable && (
            <button
              className="btn with-icon col-span-2"
              disabled={busy}
              onClick={() => ifNotStarted(() => setDialog("exercises"))}
            >
              <Icon small path={ICON.edit} />
              種目を直す
            </button>
          )}
          {open && (
            <button className="btn with-icon" disabled={busy} onClick={() => setDialog("schedule")}>
              <Icon small path={ICON.today} />
              {scheduled ? "日時を変える" : "日時を決める"}
            </button>
          )}
          {/* 途中の記録があるときに予定どおりの内容で上書きしない */}
          {open && !(startable && saved) && (
            <button className="btn with-icon" disabled={busy} onClick={() => setDialog("result")}>
              <Icon small path={ICON.check} />
              実施した
            </button>
          )}
          {open && saved && (
            <button
              className="btn"
              onClick={() => {
                if (clearSessionProgress(w.id)) setSaved(false);
                else showToast("途中の記録を消せませんでした");
              }}
            >
              途中の記録を消す
            </button>
          )}
          {w.status === "done" && (
            <>
              <button
                className="btn-primary col-span-2"
                disabled={add.isPending}
                onClick={() => again(w.date, "done")}
              >
                同じ日にもう1回した
              </button>
              <button className="btn" disabled={busy} onClick={() => setDialog("result")}>
                回数や結果を直す
              </button>
              <button
                className="btn"
                disabled={add.isPending}
                onClick={() => again(today(), "planned")}
              >
                今日の予定に入れる
              </button>
            </>
          )}
          {(w.status === "planned" || w.status === "done") && (
            <button
              className="btn with-icon col-span-2"
              disabled={busy}
              onClick={() =>
                saveMenu.mutate(copyOf(w), {
                  onSuccess: () => {
                    close();
                    showToast("マイメニューに保存しました");
                  },
                })
              }
            >
              <Icon small path={ICON.save} />
              マイメニューに保存
            </button>
          )}
          <button
            className="btn with-icon"
            disabled={busy}
            onClick={() =>
              patch.mutate(
                { id: w.id, status: open ? "skipped" : "planned" },
                {
                  onSuccess: () => {
                    close();
                    if (open) showToast("見送りにしました", toPlan);
                  },
                },
              )
            }
          >
            <Icon small path={open ? ICON.skip : ICON.today} />
            {open ? "見送る" : "予定に戻す"}
          </button>
          <button
            className="btn with-icon text-alert"
            disabled={busy}
            onClick={() => setDialog("delete")}
          >
            <Icon small path={ICON.remove} />
            削除
          </button>
        </div>
        <ErrorText error={error} />
      </Modal>

      {running && (
        <Session
          workout={w}
          onClose={() => {
            setRunning(false);
            setSaved(hasSessionProgress(w.id));
          }}
        />
      )}
      <Modal title={`${w.title}の日時`} open={dialog === "schedule"} onClose={close}>
        <form
          key={`${w.date}-${w.start_time}-${w.minutes}`}
          className="grid grid-cols-2 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const color = EVENT_COLORS.find((c) => c === form.get("color"));
            const reminder = form.get("reminder");
            const location = String(form.get("location")).trim();
            schedule.mutate(
              {
                id: w.id,
                date: String(form.get("date")),
                start_time: String(form.get("start_time")),
                minutes: Number(form.get("minutes")),
                ...(color && { color }),
                ...(reminder && {
                  reminder_minutes: reminder === "none" ? null : Number(reminder),
                }),
                ...(location && { location }),
              },
              {
                onSuccess: ({ calendar }) => {
                  void client.invalidateQueries({ queryKey: ["calendar"] });
                  // 日時の更新で説明文もそろう
                  if (calendar === "ok") edit.reset();
                  if (calendar !== "error") close();
                },
              },
            );
          }}
        >
          <label className="col-span-2 grid gap-2 text-xs text-sub">
            日付
            <input
              className="field text-ink"
              name="date"
              type="date"
              required
              defaultValue={w.date}
            />
          </label>
          <label className="grid gap-2 text-xs text-sub">
            開始時刻
            <input
              className="field text-ink"
              name="start_time"
              type="time"
              required
              defaultValue={w.start_time ?? ""}
            />
          </label>
          <label className="grid gap-2 text-xs text-sub">
            時間（分）
            <input
              className="field text-ink"
              name="minutes"
              type="number"
              inputMode="numeric"
              min="1"
              max="600"
              required
              defaultValue={w.minutes}
            />
          </label>
          <Accordion title="カレンダーの色・通知・場所" className="col-span-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-2 text-xs text-sub">
                色
                <select className="field text-ink" name="color" defaultValue="">
                  <option value="">指定しない</option>
                  {EVENT_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {COLOR_LABELS[c]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-2 text-xs text-sub">
                通知
                <select className="field text-ink" name="reminder" defaultValue="">
                  <option value="">指定しない</option>
                  {REMINDERS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="col-span-2 grid gap-2 text-xs text-sub">
                場所（ジムの名前など）
                <input className="field text-ink" name="location" maxLength={200} />
              </label>
              <p className="col-span-2 text-xs text-sub">
                指定しない項目は、カレンダーの今の設定のままです。
              </p>
            </div>
          </Accordion>
          <button className="btn-primary col-span-2" disabled={busy}>
            {w.status === "planned" && w.start_time ? "時間を更新する" : "この時間で予定する"}
          </button>
        </form>
        {dialog === "schedule" && calendarError}
        <ErrorText error={schedule.error} />
      </Modal>
      <Modal title={`${w.title}の種目`} open={dialog === "exercises"} onClose={close}>
        <form
          key={JSON.stringify(w.exercises)}
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const exercises = readExercises(new FormData(e.currentTarget));
            ifNotStarted(() => saveExercises(exercises));
          }}
        >
          <ExerciseRows initial={w.exercises} />
          <button className="btn-primary" disabled={busy}>
            この内容に直す
          </button>
          {dialog === "exercises" && syncError}
          <ErrorText error={edit.error} />
        </form>
      </Modal>
      <Modal title={`${w.title}の結果`} open={dialog === "result"} onClose={close}>
        <form
          key={JSON.stringify([w.exercises, w.effort, w.note])}
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const exercises = readExercises(form);
            patch.mutate(
              {
                id: w.id,
                status: "done",
                effort: Number(form.get("effort")),
                note: String(form.get("note")).trim() || null,
                exercises,
                title: retitle(w.title, w.exercises, exercises),
              },
              {
                onSuccess: () => {
                  close();
                  if (open) showToast("実施を記録しました", toPlan);
                  else showToast("記録を直しました");
                },
              },
            );
          }}
        >
          <ExerciseRows initial={w.exercises} />
          <EffortChoice value={w.effort} />
          <label className="grid gap-2 text-xs text-sub">
            メモ
            <input
              className="field text-ink"
              name="note"
              maxLength={1000}
              defaultValue={w.note ?? ""}
            />
          </label>
          <button className="btn-primary" disabled={busy}>
            {w.status === "done" ? "この内容に直す" : "実施したと記録する"}
          </button>
          <ErrorText error={patch.error} />
        </form>
      </Modal>
      <Modal title="運動を削除しますか" open={dialog === "delete"} onClose={close}>
        <p className="text-sm">
          「{w.title}」を消します。元には戻せません。
          {w.on_calendar && "Google カレンダーの予定も消えます。"}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" onClick={close}>
            やめる
          </button>
          <button
            className="btn border-alert text-alert"
            disabled={busy}
            onClick={() => remove.mutate(w.id)}
          >
            削除する
          </button>
        </div>
        <ErrorText error={remove.error} />
      </Modal>
    </article>
  );
};

export const AddWorkout = ({
  date,
  condition,
  done,
  open,
  onClose,
}: {
  date: string;
  condition?: number | null;
  /** もう終えた運動として記録する。false なら予定に入れる */
  done: boolean;
  open: boolean;
  onClose: () => void;
}) => {
  const add = useAction("addWorkout");
  const [weeklyBusy, setWeeklyBusy] = useState(false);
  const [length, setLength] = useState("usual");
  const { restSeconds } = usePrefs();
  const fitMenu = (menu: Menu) => {
    const adjusted = !done && history ? progressMenu(menu, history, date) : menu;
    return length === "5" || length === "10"
      ? shortenMenu(adjusted, length === "5" ? 5 : 10, restSeconds)
      : adjusted;
  };
  const busy = add.isPending || weeklyBusy;
  const remove = useAction("deleteWorkout");
  const save = (workout: Omit<NewWorkout, "date" | "status">, onSuccess?: () => void) =>
    add.mutate(
      { ...workout, date, status: done ? "done" : "planned" },
      {
        onSuccess: ({ id }) => {
          onSuccess?.();
          onClose();
          showToast(done ? "実施を記録しました" : "予定に入れました", {
            label: "取り消す",
            run: () => remove.mutateAsync(id),
          });
        },
      },
    );
  const { data: history } = useHistory();
  // 追加のたびに変えて、種目の入力欄を空に戻す
  const [added, setAdded] = useState(0);
  const [missing, setMissing] = useState(false);
  const recent = [...new Map((history ?? []).toReversed().map((w) => [w.title, w])).values()]
    .toReversed()
    .slice(0, 5);
  const recommendation = history ? recommendMenu(history, date, condition) : null;
  const recommended = recommendation && { ...recommendation, menu: fitMenu(recommendation.menu) };
  const others = recommended
    ? BODYWEIGHT_MENUS.filter((m) => m.id !== recommended.menu.id)
    : BODYWEIGHT_MENUS;
  const pickMenu = (menu: Menu) =>
    save({
      title: menu.title,
      minutes: menu.minutes,
      exercises: menu.exercises,
    });
  const menuButtons = (title: string, menus: Menu[]) => (
    <div key={title} className="grid gap-2 md:grid-cols-2">
      <h3 className="pt-2 text-xs text-sub md:col-span-2">{title}</h3>
      {menus.map((menu) => (
        <button
          key={menu.id}
          type="button"
          className="btn grid h-auto min-h-12 w-full justify-items-start py-2 text-left"
          disabled={busy}
          onClick={() => pickMenu(menu)}
        >
          <span className="flex w-full items-center gap-2">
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
      ))}
    </div>
  );
  const menuList = MENU_SECTIONS.map(({ title, ids }) =>
    menuButtons(title, others.filter((m) => ids.includes(m.id)).map(fitMenu)),
  );
  const titleField = (
    <label className="col-span-2 grid gap-2 text-xs text-sub">
      {done ? "題名（空なら種目名）" : "内容（種目を選べば、空でもかまいません）"}
      <input className="field text-ink" name="title" maxLength={100} aria-invalid={missing} />
    </label>
  );
  const minutesField = (
    <label className={`grid gap-2 text-xs text-sub ${done ? "col-span-2" : ""}`}>
      {done ? "かかった時間（分）" : "分"}
      <input
        className="field text-ink"
        name="minutes"
        type="number"
        inputMode="numeric"
        min="1"
        max="600"
        required
        defaultValue="30"
      />
    </label>
  );
  const kcalField = (
    <label className="grid gap-2 text-xs text-sub">
      消費 kcal（任意）
      <input
        className="field text-ink"
        name="kcal"
        type="number"
        inputMode="numeric"
        min="0"
        max="5000"
      />
    </label>
  );
  const templates = (
    <>
      <div className="grid gap-2">
        <h3 className="text-xs text-sub">
          器具なしのメニュー（押すと、そのまま{done ? "記録します" : "予定に入ります"}）
        </h3>
        {!done && <p className="text-xs text-sub">回数は前回の結果に合わせます</p>}
        <Segmented
          legend="長さ"
          name="menu-length"
          defaultValue="usual"
          options={[
            { value: "5", label: "5分" },
            { value: "10", label: "10分" },
            { value: "usual", label: "いつもの長さ" },
          ]}
          onChange={setLength}
        />
        {recommended ? (
          <>
            <button
              type="button"
              className="btn grid h-auto min-h-12 w-full justify-items-start py-2 text-left"
              disabled={busy}
              onClick={() => pickMenu(recommended.menu)}
            >
              <span className="flex w-full items-center gap-2">
                <span className="shrink-0 rounded-full bg-accent px-2 text-xs font-semibold text-on-accent">
                  おすすめ
                </span>
                <span className="truncate font-bold">{recommended.menu.title}</span>
                <span className="ml-auto shrink-0">
                  <Stat icon={ICON.time} label="時間">
                    <Amount value={recommended.menu.minutes} unit="分" />
                  </Stat>
                </span>
              </span>
              <span className="text-note font-normal text-sub">{recommended.reason}</span>
              <span className="w-full truncate text-note font-normal text-sub">
                {recommended.menu.exercises.map((e) => e.name).join("・")}
              </span>
            </button>
            <Accordion title="ほかのメニューを見る">{menuList}</Accordion>
          </>
        ) : (
          menuList
        )}
      </div>
      {open && !done && (
        <WeekPlan history={history} busy={busy} onBusy={setWeeklyBusy} onClose={onClose} />
      )}
      {recent.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-xs text-sub">
            前にした運動から（押すと、同じ内容で{done ? "記録します" : "予定に入ります"}）
          </h3>
          <div className="flex flex-wrap gap-2">
            {recent.map((w) => (
              <button key={w.id} className="btn" disabled={busy} onClick={() => save(copyOf(w))}>
                {w.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
  const form = (
    <form
      className="grid grid-cols-2 gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const target = e.currentTarget;
        const form = new FormData(target);
        const exercises = readExercises(form);
        const title =
          String(form.get("title")).trim() ||
          exercises
            .map((x) => x.name)
            .join("・")
            .slice(0, 100);
        if (!title) {
          setMissing(true);
          return;
        }
        setMissing(false);
        save(
          {
            title,
            minutes: Number(form.get("minutes")),
            kcal: form.get("kcal") ? Number(form.get("kcal")) : null,
            exercises,
          },
          () => {
            target.reset();
            setAdded(added + 1);
          },
        );
      }}
    >
      {done ? (
        <>
          <div className="col-span-2 grid gap-2">
            <h3 className="text-sm font-bold">何をしましたか</h3>
            <ExerciseRows key={added} record />
          </div>
          {minutesField}
          <Accordion title="題名・消費 kcal（任意）" className="col-span-2">
            <div className="grid grid-cols-2 gap-2">
              {titleField}
              {kcalField}
            </div>
          </Accordion>
        </>
      ) : (
        <>
          {titleField}
          {minutesField}
          {kcalField}
          <div className="col-span-2">
            <p className="text-xs text-sub">種目（選ぶと、その種目に合う欄が出ます）</p>
            <ExerciseRows key={added} />
          </div>
        </>
      )}
      <button className="btn-primary col-span-2" disabled={busy}>
        {done ? "記録する" : "予定に入れる"}
      </button>
      <div className="col-span-2">
        <ErrorText
          error={
            missing
              ? new Error(done ? "種目を選んでください" : "内容を入れるか、種目を選んでください")
              : add.error
          }
        />
      </div>
    </form>
  );
  return (
    <Modal title={done ? "した運動を記録" : "運動の予定を追加"} open={open} onClose={onClose}>
      <MyMenus open={open} busy={busy} done={done} onPick={save} />
      {done ? (
        <>
          {form}
          <Accordion title="メニューや前にした運動から記録する">
            <div className="grid gap-4">{templates}</div>
          </Accordion>
        </>
      ) : (
        <>
          {templates}
          {form}
        </>
      )}
    </Modal>
  );
};
