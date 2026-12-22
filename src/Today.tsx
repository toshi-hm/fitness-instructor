import { useState } from "react";

import type { Day, Meal } from "../shared/schema.ts";
import { addDays, formatDate, today, useAction, useCalendar, useDays } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { Progress } from "./Goals.tsx";
import { MuseExchange } from "./MuseExchange.tsx";
import { WeekStrip } from "./WeekStrip.tsx";
import { AddWorkout, WorkoutCard } from "./Workouts.tsx";

const SLOT = { breakfast: "朝", lunch: "昼", dinner: "夜" } as const;
const PORTIONS = [0, 0.5, 1, 1.5, 2, 3];

const MealRow = ({ meal }: { meal: Meal }) => {
  const patch = useAction("patchMeal");
  const portions = [...new Set([...PORTIONS, meal.portion])].sort((a, b) => a - b);
  return (
    <li className="py-2">
      <div className="flex items-center gap-3">
        <span className="text-sm text-sub">{SLOT[meal.slot]}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{meal.name}</p>
          <p className="text-xs text-sub tabular-nums">
            {meal.kcal === null
              ? "kcal 未推定（Muse に聞くと入ります）"
              : `1人前 約${meal.kcal}kcal${meal.protein_g === null ? "" : `・たんぱく質 ${meal.protein_g}g`}`}
          </p>
        </div>
        <select
          className="field w-28 shrink-0"
          aria-label={`${meal.name}を食べた量`}
          value={meal.portion}
          disabled={patch.isPending}
          onChange={(e) => patch.mutate({ id: meal.recipe_id, portion: Number(e.target.value) })}
        >
          {portions.map((p) => (
            <option key={p} value={p}>
              {p === 0 ? "なし" : `${p}人前`}
            </option>
          ))}
        </select>
      </div>
      <ErrorText error={patch.error} />
    </li>
  );
};

/** 並びは DB の値。0 番目は未記録 */
const CONDITIONS = ["なし", "悪い", "低め", "ふつう", "良い", "最高"];

const HealthForm = ({ day }: { day: Day }) => {
  const save = useAction("putHealth");
  const h = day.health;
  return (
    <form
      key={JSON.stringify([h?.weight_kg, h?.sleep_hours, h?.condition, h?.note])}
      className="grid grid-cols-2 gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const num = (name: string) => {
          const value = form.get(name);
          return value ? Number(value) : null;
        };
        const weight_kg = num("weight_kg");
        const sleep_hours = num("sleep_hours");
        save.mutate({
          date: day.date,
          // 画面を開いたあとにヘルスケアから届いた値を、古い表示で消さない
          ...(weight_kg !== (h?.weight_kg ?? null) && { weight_kg }),
          ...(sleep_hours !== (h?.sleep_hours ?? null) && { sleep_hours }),
          condition: num("condition"),
          note: String(form.get("note")).trim() || null,
        });
      }}
    >
      <label className="grid gap-1 text-xs text-sub">
        体重 kg
        <input
          className="field text-ink"
          name="weight_kg"
          type="number"
          inputMode="decimal"
          step="0.1"
          min="20"
          max="400"
          defaultValue={h?.weight_kg ?? ""}
        />
      </label>
      <label className="grid gap-1 text-xs text-sub">
        睡眠 時間
        <input
          className="field text-ink"
          name="sleep_hours"
          type="number"
          inputMode="decimal"
          step="0.1"
          min="0"
          max="24"
          defaultValue={h?.sleep_hours ?? ""}
        />
      </label>
      <fieldset className="col-span-2 grid grid-cols-6 gap-2">
        <legend className="mb-1 text-xs text-sub">体調</legend>
        {CONDITIONS.map((label, i) => (
          <label key={label} className="choice">
            <input
              className="sr-only"
              type="radio"
              name="condition"
              value={i || ""}
              defaultChecked={(h?.condition ?? 0) === i}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="col-span-2 grid gap-1 text-xs text-sub">
        メモ（痛み・疲れなど）
        <input
          className="field text-ink"
          name="note"
          maxLength={1000}
          defaultValue={h?.note ?? ""}
        />
      </label>
      <div className="col-span-2 flex items-center gap-3">
        <button className="btn" disabled={save.isPending}>
          体調を保存
        </button>
        <span role="status" className="text-sm text-sub">
          {save.isSuccess && "保存しました"}
        </span>
      </div>
      <div className="col-span-2">
        <ErrorText error={save.error} />
      </div>
    </form>
  );
};

const Calendar = ({ date }: { date: string }) => {
  const { data, error } = useCalendar(date);
  if (error || data?.status === "error") {
    return (
      <p role="alert" className="text-sm text-alert">
        Google カレンダーを読めませんでした。続く場合は設定から接続し直してください。
      </p>
    );
  }
  if (data?.status !== "ok") return null;
  return (
    <div className="text-sm text-sub">
      <h3 className="font-semibold">この日の他の予定</h3>
      {data.events.length === 0 && <p>なし</p>}
      <ul>
        {data.events.map((e, i) => (
          <li key={i} className="tabular-nums">
            {e.start ? `${e.start}〜${e.end}` : "終日"} {e.title}
          </li>
        ))}
      </ul>
    </div>
  );
};

export const Today = () => {
  const [date, setDate] = useState(today);
  const from = addDays(date, -7);
  const { data, error, isPending } = useDays(from, addDays(date, 7));
  const day = data?.days.find((d) => d.date === date);

  return (
    <div className="grid gap-6">
      <header className="flex items-center gap-2">
        <button className="btn" aria-label="前の日" onClick={() => setDate(addDays(date, -1))}>
          ←
        </button>
        <h1 className="flex-1 text-center text-xl font-bold">{formatDate(date)}</h1>
        {date !== today() && (
          <button className="btn" onClick={() => setDate(today())}>
            今日
          </button>
        )}
        <button className="btn" aria-label="次の日" onClick={() => setDate(addDays(date, 1))}>
          →
        </button>
      </header>
      <ErrorText error={error} />
      {isPending && <p role="status">読み込み中…</p>}
      {data && day && (
        <>
          <WeekStrip
            days={data.days}
            goal={data.goals.weekly_minutes}
            date={date}
            onSelect={setDate}
          />
          <Progress day={day} goals={data.goals} />

          <section className="grid gap-3">
            <h2 className="font-bold">運動</h2>
            {day.workouts.length === 0 && (
              <p className="text-sm text-sub">
                まだありません。Muse に提案してもらうか、自分で追加してください。
              </p>
            )}
            {day.workouts.map((w) => (
              <WorkoutCard key={w.id} workout={w} />
            ))}
            <AddWorkout key={date} date={date} />
            <Calendar date={date} />
          </section>

          <section>
            <h2 className="font-bold">食事</h2>
            {data.housekeeper === "error" && (
              <p role="alert" className="text-sm text-alert">
                housekeeper から献立を取得できませんでした。
              </p>
            )}
            {data.housekeeper === "unconfigured" && (
              <p className="text-sm text-sub">housekeeper が未接続です（README の手順 2）。</p>
            )}
            {data.housekeeper === "ok" && day.meals.length === 0 && (
              <p className="text-sm text-sub">この日の献立は housekeeper にありません。</p>
            )}
            <ul className="divide-y divide-line">
              {day.meals.map((m) => (
                <MealRow key={m.recipe_id} meal={m} />
              ))}
            </ul>
          </section>

          <section className="grid gap-3">
            <h2 className="font-bold">体調</h2>
            <HealthForm key={date} day={day} />
          </section>

          <MuseExchange data={data} date={date} />
        </>
      )}
    </div>
  );
};
