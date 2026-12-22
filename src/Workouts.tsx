import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { EVENT_COLORS, type Workout } from "../shared/schema.ts";
import { today, useAction, useHistory } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { describe, EFFORTS, sessionKey } from "./exercises.ts";
import { EffortChoice, Session } from "./Session.tsx";
import { Accordion, Menu, Modal } from "./ui.tsx";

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

export const WorkoutCard = ({ workout: w, index }: { workout: Workout; index: number }) => {
  const client = useQueryClient();
  const schedule = useAction("schedule");
  const patch = useAction("patchWorkout");
  const remove = useAction("deleteWorkout");
  const add = useAction("addWorkout");
  const [dialog, setDialog] = useState<"schedule" | "result" | "delete" | null>(null);
  const close = () => setDialog(null);
  const [running, setRunning] = useState(false);
  const [saved, setSaved] = useState(() => localStorage.getItem(sessionKey(w.id)) !== null);
  const open = w.status === "proposed" || w.status === "planned";
  const busy = schedule.isPending || patch.isPending || remove.isPending;
  const startable = open && w.exercises.length > 0 && (saved || w.date <= today());

  const start = () => {
    // 提案のままだと、運動中の Muse の再提案で消えることがある
    if (w.status === "planned") setRunning(true);
    else patch.mutate({ id: w.id, status: "planned" }, { onSuccess: () => setRunning(true) });
  };

  const scheduled = w.status === "planned" && w.start_time !== null;
  const again = () =>
    add.mutate({
      date: today(),
      title: w.title,
      minutes: w.minutes,
      kcal: w.kcal,
      exercises: w.exercises,
    });

  const calendarError = schedule.data?.calendar === "error" && (
    <p role="alert" className="text-sm text-alert">
      予定は保存しましたが、Google カレンダーには登録できませんでした。もう一度お試しください。
    </p>
  );

  return (
    <article
      className={`panel relative grid animate-appear gap-4 focus-within:z-10 ${w.status === "skipped" ? "text-sub" : ""}`}
      style={{ animationDelay: `${index * 80}ms` }}
    >
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap gap-2 pb-2 text-xs font-semibold">
            <span
              className={`rounded-full px-2 ${w.status === "done" ? "bg-accent text-on-accent" : "bg-soft"}`}
            >
              {STATUS[w.status]}
            </span>
            {w.on_calendar && <span className="text-sub">カレンダー登録済み</span>}
          </p>
          <h3 className="text-lg font-bold">{w.title}</h3>
          <p className="text-sm text-sub tabular-nums">
            {[w.start_time, `${w.minutes}分`, w.kcal !== null && `約${w.kcal}kcal`]
              .filter(Boolean)
              .join("・")}
          </p>
        </div>
        <Menu
          label={`${w.title}の操作`}
          items={[
            ...(open
              ? [{ label: "見送る", onSelect: () => patch.mutate({ id: w.id, status: "skipped" }) }]
              : [
                  {
                    label: "予定に戻す",
                    onSelect: () => patch.mutate({ id: w.id, status: "planned" }),
                  },
                ]),
            ...(w.status === "done" ? [{ label: "今日もう一度", onSelect: again }] : []),
            ...(open && saved
              ? [
                  {
                    label: "途中の記録を消す",
                    onSelect: () => {
                      localStorage.removeItem(sessionKey(w.id));
                      setSaved(false);
                    },
                  },
                ]
              : []),
            { label: "削除", danger: true, onSelect: () => setDialog("delete") },
          ]}
        />
      </header>
      {w.exercises.length > 0 && (
        <ul className="grid gap-2 text-sm">
          {w.exercises.map((e, i) => (
            <li key={i}>
              <span className="font-semibold">{e.name}</span>{" "}
              <span className="text-sub">{describe(e)}</span>
            </li>
          ))}
        </ul>
      )}
      {w.reason && (
        <Accordion title="Muse がすすめる理由">
          <p className="text-sm text-sub">{w.reason}</p>
        </Accordion>
      )}
      {!open && (w.effort || w.note) && (
        <p className="text-sm">
          {[w.effort && EFFORTS[w.effort - 1], w.note].filter(Boolean).join("・")}
        </p>
      )}

      {open && (
        <div className="grid grid-cols-2 gap-2">
          {startable && (
            <button className="btn-primary col-span-2" disabled={busy} onClick={start}>
              {saved ? "運動を再開する" : "運動をはじめる"}
            </button>
          )}
          <button
            className={w.status === "proposed" && !startable ? "btn-primary" : "btn"}
            disabled={busy}
            onClick={() => setDialog("schedule")}
          >
            {scheduled ? "日時を変える" : "日時を決める"}
          </button>
          {/* 途中の記録があるときに予定どおりの内容で上書きしない */}
          {!(startable && saved) && (
            <button className="btn" disabled={busy} onClick={() => setDialog("result")}>
              実施した
            </button>
          )}
        </div>
      )}
      {dialog === null && calendarError}
      <p role="status" className="text-sm text-sub empty:hidden">
        {add.isSuccess && "今日の予定に追加しました"}
      </p>
      <ErrorText error={schedule.error ?? patch.error ?? remove.error ?? add.error} />

      {running && (
        <Session
          workout={w}
          onClose={() => {
            setRunning(false);
            setSaved(localStorage.getItem(sessionKey(w.id)) !== null);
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
                  if (calendar !== "error") close();
                },
              },
            );
          }}
        >
          <input
            className="field col-span-2"
            aria-label="日付"
            name="date"
            type="date"
            required
            defaultValue={w.date}
          />
          <input
            className="field"
            aria-label="開始時刻"
            name="start_time"
            type="time"
            required
            defaultValue={w.start_time ?? ""}
          />
          <input
            className="field"
            aria-label="時間（分）"
            name="minutes"
            type="number"
            inputMode="numeric"
            min="1"
            max="600"
            required
            defaultValue={w.minutes}
          />
          <Accordion title="カレンダーの色・通知・場所" className="col-span-2">
            <div className="grid grid-cols-2 gap-2">
              <select className="field" aria-label="カレンダーの色" name="color" defaultValue="">
                <option value="">色: 指定しない</option>
                {EVENT_COLORS.map((c) => (
                  <option key={c} value={c}>
                    {COLOR_LABELS[c]}
                  </option>
                ))}
              </select>
              <select className="field" aria-label="通知" name="reminder" defaultValue="">
                <option value="">通知: 指定しない</option>
                {REMINDERS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <input
                className="field col-span-2"
                aria-label="場所"
                name="location"
                maxLength={200}
                placeholder="場所（ジムの名前など）"
              />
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
      <Modal title={`${w.title}の結果`} open={dialog === "result"} onClose={close}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            patch.mutate(
              {
                id: w.id,
                status: "done",
                effort: Number(form.get("effort")),
                note: String(form.get("note")).trim() || null,
              },
              { onSuccess: close },
            );
          }}
        >
          <EffortChoice />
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
            実施したと記録する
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

export const AddWorkout = ({ date }: { date: string }) => {
  const add = useAction("addWorkout");
  const { data: history = [] } = useHistory();
  const [rows, setRows] = useState<number[]>([]);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const recent = [...new Map(history.toReversed().map((w) => [w.title, w])).values()]
    .toReversed()
    .slice(0, 5);
  const names = [...new Set(history.flatMap((w) => w.exercises.map((e) => e.name)))];
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        ＋ 運動を追加する
      </button>
      <Modal title="運動を追加" open={open} onClose={() => setOpen(false)}>
        {recent.length > 0 && (
          <div className="grid gap-2">
            <h3 className="text-xs text-sub">前にした運動から（押すとこの日の予定に入ります）</h3>
            <div className="flex flex-wrap gap-2">
              {recent.map((w) => (
                <button
                  key={w.id}
                  className="btn"
                  disabled={add.isPending}
                  onClick={() =>
                    add.mutate(
                      {
                        date,
                        title: w.title,
                        minutes: w.minutes,
                        kcal: w.kcal,
                        exercises: w.exercises,
                      },
                      { onSuccess: () => setOpen(false) },
                    )
                  }
                >
                  {w.title}
                </button>
              ))}
            </div>
          </div>
        )}
        <form
          className="grid grid-cols-2 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const target = e.currentTarget;
            const form = new FormData(target);
            const column = (name: string) => form.getAll(name).map((v) => Number(v) || null);
            const [weights, reps, sets] = [
              column("ex_weight"),
              column("ex_reps"),
              column("ex_sets"),
            ];
            add.mutate(
              {
                date,
                title: String(form.get("title")),
                minutes: Number(form.get("minutes")),
                kcal: form.get("kcal") ? Number(form.get("kcal")) : null,
                exercises: form.getAll("ex_name").map((name, i) => ({
                  name: String(name),
                  weight_kg: weights[i],
                  reps: reps[i],
                  sets: sets[i],
                })),
              },
              {
                onSuccess: () => {
                  target.reset();
                  setRows([]);
                  setOpen(false);
                },
              },
            );
          }}
        >
          <label className="col-span-2 grid gap-2 text-xs text-sub">
            内容
            <input className="field text-ink" name="title" required maxLength={100} />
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
              defaultValue="30"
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
            />
          </label>
          <datalist id={listId}>
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          {rows.map((id, i) => (
            <fieldset
              key={id}
              className="col-span-2 grid grid-cols-3 gap-2 border-t border-line pt-4"
            >
              <legend className="sr-only">種目 {i + 1}</legend>
              <div className="col-span-3 flex gap-2">
                <input
                  className="field"
                  name="ex_name"
                  aria-label="種目名"
                  placeholder="種目名"
                  list={listId}
                  required
                  maxLength={100}
                />
                <button
                  type="button"
                  className="btn shrink-0"
                  onClick={() => setRows(rows.filter((r) => r !== id))}
                >
                  外す
                </button>
              </div>
              {(
                [
                  ["ex_weight", "重量 kg", 500, 0.5],
                  ["ex_reps", "回数", 1000, 1],
                  ["ex_sets", "セット", 50, 1],
                ] as const
              ).map(([name, label, max, step]) => (
                <label key={name} className="grid gap-2 text-xs text-sub">
                  {label}
                  <input
                    className="field text-ink"
                    name={name}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={max}
                    step={step}
                  />
                </label>
              ))}
            </fieldset>
          ))}
          {rows.length < 30 && (
            <button
              type="button"
              className="btn"
              onClick={() => setRows([...rows, (rows.at(-1) ?? 0) + 1])}
            >
              種目を足す
            </button>
          )}
          <button className="btn-primary" disabled={add.isPending}>
            追加
          </button>
          <div className="col-span-2">
            <ErrorText error={add.error} />
          </div>
        </form>
      </Modal>
    </>
  );
};
