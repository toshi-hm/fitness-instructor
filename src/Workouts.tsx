import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { EVENT_COLORS, type Workout } from "../shared/schema.ts";
import { today, useAction, useHistory } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { describe, EFFORTS, sessionKey } from "./exercises.ts";
import { EffortChoice, Session } from "./Session.tsx";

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

export const WorkoutCard = ({ workout: w }: { workout: Workout }) => {
  const client = useQueryClient();
  const schedule = useAction("schedule");
  const patch = useAction("patchWorkout");
  const remove = useAction("deleteWorkout");
  const add = useAction("addWorkout");
  const [confirming, setConfirming] = useState(false);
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

  return (
    <article className={`panel grid gap-3 ${w.status === "skipped" ? "opacity-70" : ""}`}>
      <header>
        <p className={`text-xs font-semibold ${w.status === "done" ? "text-accent" : "text-sub"}`}>
          {STATUS[w.status]}
          {w.on_calendar && "・カレンダー登録済み"}
        </p>
        <h3 className="text-lg font-bold">{w.title}</h3>
        <p className="text-sm text-sub tabular-nums">
          {[w.start_time, `${w.minutes}分`, w.kcal !== null && `約${w.kcal}kcal`]
            .filter(Boolean)
            .join("・")}
        </p>
      </header>
      {w.exercises.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {w.exercises.map((e, i) => (
            <li key={i}>
              <span className="font-semibold">{e.name}</span>{" "}
              <span className="text-sub">{describe(e)}</span>
            </li>
          ))}
        </ul>
      )}
      {w.reason && <p className="text-sm text-sub">{w.reason}</p>}

      {startable && (
        <button className="btn-primary min-h-14 text-base" disabled={busy} onClick={start}>
          {saved ? "運動を再開する" : "運動をはじめる"}
        </button>
      )}
      {running && (
        <Session
          workout={w}
          onClose={() => {
            setRunning(false);
            setSaved(localStorage.getItem(sessionKey(w.id)) !== null);
          }}
        />
      )}
      {startable && saved && (
        <button
          className="min-h-11 justify-self-start text-sm text-sub underline"
          onClick={() => {
            localStorage.removeItem(sessionKey(w.id));
            setSaved(false);
          }}
        >
          途中の記録を消して、別の方法で記録する
        </button>
      )}

      {open && (
        <details open={w.status === "proposed" || !w.start_time}>
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">
            {w.status === "planned" && w.start_time ? "日時とカレンダーを変える" : "日時を決める"}
          </summary>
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
                { onSuccess: () => client.invalidateQueries({ queryKey: ["calendar"] }) },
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
            <details className="col-span-2">
              <summary className="min-h-11 cursor-pointer py-3 text-sm text-sub">
                カレンダーの色・通知・場所
              </summary>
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
            </details>
            <button
              className={`col-span-2 ${w.status === "proposed" ? "btn-primary" : "btn"}`}
              disabled={busy}
            >
              {w.status === "planned" && w.start_time ? "時間を更新する" : "この時間で予定する"}
            </button>
          </form>
        </details>
      )}
      {schedule.data?.calendar === "error" && (
        <p role="alert" className="text-sm text-alert">
          予定は保存しましたが、Google カレンダーには登録できませんでした。もう一度お試しください。
        </p>
      )}

      {/* 途中の記録があるときに予定どおりの内容で上書きしない */}
      {open && !(startable && saved) && (
        <form
          className="grid grid-cols-2 gap-2 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            patch.mutate({
              id: w.id,
              status: "done",
              effort: Number(form.get("effort")),
              note: String(form.get("note")).trim() || null,
            });
          }}
        >
          <div className="col-span-2">
            <EffortChoice />
          </div>
          <input
            className="field col-span-2"
            aria-label="実施メモ"
            name="note"
            maxLength={1000}
            placeholder="メモ"
            defaultValue={w.note ?? ""}
          />
          <button
            className={w.status === "planned" && !startable ? "btn-primary" : "btn"}
            disabled={busy}
          >
            実施した
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => patch.mutate({ id: w.id, status: "skipped" })}
          >
            見送る
          </button>
        </form>
      )}
      {!open && (
        <p className="text-sm">
          {[w.effort && EFFORTS[w.effort - 1], w.note].filter(Boolean).join("・")}
        </p>
      )}

      <div className="flex gap-4 text-sm">
        {!open && (
          <button
            className="min-h-11 text-sub underline"
            disabled={busy}
            onClick={() => patch.mutate({ id: w.id, status: "planned" })}
          >
            予定に戻す
          </button>
        )}
        {w.status === "done" && (
          <button
            className="min-h-11 text-sub underline"
            disabled={add.isPending}
            onClick={() =>
              add.mutate({
                date: today(),
                title: w.title,
                minutes: w.minutes,
                kcal: w.kcal,
                exercises: w.exercises,
              })
            }
          >
            今日もう一度
          </button>
        )}
        <button
          className={`min-h-11 underline ${confirming ? "text-alert" : "text-sub"}`}
          disabled={busy}
          onBlur={() => setConfirming(false)}
          onClick={() => (confirming ? remove.mutate(w.id) : setConfirming(true))}
        >
          {confirming ? "本当に削除する" : "削除"}
        </button>
      </div>
      <p role="status" className="text-sm text-sub empty:hidden">
        {add.isSuccess && "今日の予定に追加しました"}
      </p>
      <ErrorText error={schedule.error ?? patch.error ?? remove.error ?? add.error} />
    </article>
  );
};

export const AddWorkout = ({ date }: { date: string }) => {
  const add = useAction("addWorkout");
  const { data: history = [] } = useHistory();
  const [rows, setRows] = useState<number[]>([]);
  const listId = useId();
  const recent = [...new Map(history.toReversed().map((w) => [w.title, w])).values()]
    .toReversed()
    .slice(0, 5);
  const names = [...new Set(history.flatMap((w) => w.exercises.map((e) => e.name)))];
  return (
    <details className="panel">
      <summary className="cursor-pointer text-sm font-semibold">自分で追加</summary>
      {recent.length > 0 && (
        <div className="mt-3 grid gap-2">
          <h3 className="text-xs text-sub">前にした運動から（押すとこの日の予定に入ります）</h3>
          <div className="flex flex-wrap gap-2">
            {recent.map((w) => (
              <button
                key={w.id}
                className="btn"
                disabled={add.isPending}
                onClick={() =>
                  add.mutate({
                    date,
                    title: w.title,
                    minutes: w.minutes,
                    kcal: w.kcal,
                    exercises: w.exercises,
                  })
                }
              >
                {w.title}
              </button>
            ))}
          </div>
        </div>
      )}
      <form
        className="mt-3 grid grid-cols-2 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const target = e.currentTarget;
          const form = new FormData(target);
          const column = (name: string) => form.getAll(name).map((v) => Number(v) || null);
          const [weights, reps, sets] = [column("ex_weight"), column("ex_reps"), column("ex_sets")];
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
              },
            },
          );
        }}
      >
        <label className="col-span-2 grid gap-1 text-xs text-sub">
          内容
          <input className="field text-ink" name="title" required maxLength={100} />
        </label>
        <label className="grid gap-1 text-xs text-sub">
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
        <label className="grid gap-1 text-xs text-sub">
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
            className="col-span-2 grid grid-cols-3 gap-2 border-t border-line pt-3"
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
              <label key={name} className="grid gap-1 text-xs text-sub">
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
    </details>
  );
};
