import { type ReactNode, useState } from "react";

import type { Day, DaysResponse, Goals, Meal } from "../shared/schema.ts";
import {
  addDays,
  formatDate,
  timeNow,
  today,
  useAction,
  useCalendar,
  useDays,
  weekOf,
} from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { Progress } from "./Goals.tsx";
import { MuseExchange } from "./MuseExchange.tsx";
import { navigate } from "./prefs.ts";
import { markUnsaved, useSwipe } from "./swipe.ts";
import { Icon, Menu, Modal, Segmented, Skeleton, Tile } from "./ui.tsx";
import { WeekStrip } from "./WeekStrip.tsx";
import { AddWorkout, WorkoutRow } from "./Workouts.tsx";

const SLOT = { breakfast: "朝", lunch: "昼", dinner: "夜" } as const;
const PORTIONS = [0, 0.5, 1, 1.5, 2, 3];

const MealRow = ({ meal }: { meal: Meal }) => {
  const patch = useAction("patchMeal");
  const portions = [...new Set([...PORTIONS, meal.portion])].sort((a, b) => a - b);
  return (
    <li className="py-2">
      <div className="flex items-center gap-4">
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
      className="grid grid-cols-2 gap-4"
      onChange={markUnsaved}
      onSubmit={(e) => {
        e.preventDefault();
        const target = e.currentTarget;
        // 保存後の読み直しでフォームが作り直されても閉じられるよう、先に控える
        const dialog = target.closest("dialog");
        const form = new FormData(target);
        const num = (name: string) => {
          const value = form.get(name);
          return value ? Number(value) : null;
        };
        const weight_kg = num("weight_kg");
        const sleep_hours = num("sleep_hours");
        save.mutate(
          {
            date: day.date,
            // 画面を開いたあとにヘルスケアから届いた値を、古い表示で消さない
            ...(weight_kg !== (h?.weight_kg ?? null) && { weight_kg }),
            ...(sleep_hours !== (h?.sleep_hours ?? null) && { sleep_hours }),
            condition: num("condition"),
            note: String(form.get("note")).trim() || null,
          },
          {
            onSuccess: () => {
              delete target.dataset.unsaved;
              dialog?.close();
            },
          },
        );
      }}
    >
      <label className="grid gap-2 text-xs text-sub">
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
      <label className="grid gap-2 text-xs text-sub">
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
      <div className="col-span-2">
        <Segmented
          legend="体調"
          name="condition"
          options={CONDITIONS.map((label, i) => ({ value: i ? String(i) : "", label }))}
          defaultValue={String(h?.condition ?? "")}
        />
      </div>
      <label className="col-span-2 grid gap-2 text-xs text-sub">
        メモ（痛み・疲れなど）
        <input
          className="field text-ink"
          name="note"
          maxLength={1000}
          defaultValue={h?.note ?? ""}
        />
      </label>
      <button className="btn-primary col-span-2" disabled={save.isPending}>
        体調を保存
      </button>
      <div className="col-span-2">
        <ErrorText error={save.error} />
      </div>
    </form>
  );
};

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <span className="flex w-full gap-2 text-xs">
    <span className="shrink-0 text-sub">{label}</span>
    <span className="min-w-0 truncate tabular-nums">{children}</span>
  </span>
);

const Meals = ({ day, status }: { day: Day; status: DaysResponse["housekeeper"] }) => {
  const eat = useAction("eatMeals");
  const rest = day.meals.filter((m) => m.portion === 0);
  const problem =
    status === "error"
      ? "housekeeper から献立を取得できませんでした。"
      : status === "unconfigured"
        ? "housekeeper が未接続です（README の手順 2）。"
        : day.meals.length === 0 && "この日の献立は housekeeper にありません。";
  return (
    <Tile
      title="食事"
      summary={
        problem ? (
          <span
            role={status === "error" ? "alert" : undefined}
            className={`text-xs ${status === "error" ? "text-alert" : "text-sub"}`}
          >
            {problem}
          </span>
        ) : (
          (["breakfast", "lunch", "dinner"] as const).map((slot) => (
            <Line key={slot} label={SLOT[slot]}>
              {day.meals
                .filter((m) => m.slot === slot)
                .map((m) => `${m.portion > 0 ? "✓" : ""}${m.name}`)
                .join("、") || "—"}
            </Line>
          ))
        )
      }
    >
      {problem && <p className="text-sm text-sub">{problem}</p>}
      {rest.length > 1 && (
        <button
          className="btn"
          disabled={eat.isPending}
          onClick={() => {
            eat.mutate(rest.map((m) => m.recipe_id));
          }}
        >
          残り{rest.length}品を、すべて1人前食べた
        </button>
      )}
      {eat.data !== undefined && eat.data.failed > 0 && (
        <p role="alert" className="text-sm text-alert">
          {eat.data.failed}品を記録できませんでした。もう一度お試しください。
        </p>
      )}
      <ul className="divide-y divide-line">
        {day.meals.map((m) => (
          <MealRow key={m.recipe_id} meal={m} />
        ))}
      </ul>
    </Tile>
  );
};

const HealthTile = ({ day }: { day: Day }) => {
  const h = day.health;
  return (
    <Tile
      title="体調"
      summary={
        <>
          <Line label="体重">{h?.weight_kg ? `${h.weight_kg}kg` : "—"}</Line>
          <Line label="睡眠">{h?.sleep_hours ? `${h.sleep_hours}時間` : "—"}</Line>
          <Line label="体調">
            {[h?.condition ? CONDITIONS[h.condition] : "—", h?.note].filter(Boolean).join("・")}
          </Line>
        </>
      }
    >
      <HealthForm day={day} />
    </Tile>
  );
};

/** いちばん近い予定だけを見せ、押すとその日の予定をすべて出す */
const Calendar = ({ date }: { date: string }) => {
  const { data, error } = useCalendar(date);
  const [open, setOpen] = useState(false);
  const failed = error !== null || data?.status === "error";
  if (!failed && data?.status !== "ok") return null;
  const events = failed ? [] : (data?.events ?? []);
  const next =
    date === today() ? (events.find((e) => (e.end ?? "") > timeNow()) ?? events[0]) : events[0];
  const text = (e: (typeof events)[number]) =>
    `${e.start ? `${e.start}〜${e.end}` : "終日"} ${e.title}`;
  return (
    <>
      <button
        type="button"
        className={`min-h-12 w-full truncate text-right text-xs tabular-nums ${failed ? "text-alert" : "text-sub"}`}
        onClick={() => setOpen(true)}
      >
        {failed
          ? "カレンダーを読めません"
          : next
            ? `${events.length > 1 ? `予定${events.length}件 ` : ""}${text(next)}`
            : "他の予定なし"}
      </button>
      <Modal title="この日の他の予定" open={open} onClose={() => setOpen(false)}>
        {failed ? (
          <p role="alert" className="text-sm text-alert">
            Google カレンダーを読めませんでした。続く場合は設定から接続し直してください。
          </p>
        ) : (
          <ul className="grid gap-2 text-sm tabular-nums">
            {events.length === 0 && <li>なし</li>}
            {events.map((e, i) => (
              <li key={i}>{text(e)}</li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
};

/** 目標まであとどれだけか。いちばん先に足りないものを 1 つだけ */
const remaining = (day: Day, goals: Goals, weekMinutes: number) => {
  const minutes = (goals.weekly_minutes ?? 0) - weekMinutes;
  const protein = Math.ceil((goals.protein_g ?? 0) - day.intake_protein_g);
  if (minutes > 0) return `今週の運動 あと${minutes}分`;
  if (protein > 0) return `たんぱく質 あと${protein}g`;
  return goals.weekly_minutes === null ? "" : "今週の運動は目標達成";
};

export const Today = ({ menu }: { menu: ReactNode }) => {
  const [date, setDate] = useState(today);
  const [dialog, setDialog] = useState<"add" | "muse" | null>(null);
  const { data, error } = useDays(date);
  // 記録の読み込みを待たず、同時に読み始める。表示は Calendar で行う
  useCalendar(date);
  const day = data?.days.find((d) => d.date === date);

  const select = (next: string) => {
    if (next !== date) navigate(() => setDate(next), next < date ? "back" : "forward");
  };
  const swipe = useSwipe(
    () => setDate(addDays(date, -1)),
    () => setDate(addDays(date, 1)),
  );
  const week = weekOf(date);
  const weekMinutes =
    data?.days
      .filter((d) => week.includes(d.date))
      .flatMap((d) => d.workouts.filter((w) => w.status === "done"))
      .reduce((sum, w) => sum + w.minutes, 0) ?? 0;

  return (
    <div className="flex grow flex-col gap-2 md:gap-4" {...swipe}>
      <header className="flex min-h-12 items-center gap-2">
        {menu}
        <button className="btn-icon" aria-label="前の日" onClick={() => select(addDays(date, -1))}>
          <Icon path="M15 6l-6 6 6 6" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="text-lg leading-tight font-bold">{formatDate(date)}</h1>
          <p role="status" className="truncate text-xs text-sub">
            {data?.stored
              ? "前回の内容・更新中"
              : data && day && date === today() && remaining(day, data.goals, weekMinutes)}
          </p>
        </div>
        {date !== today() && (
          <button className="btn animate-pop" onClick={() => select(today())}>
            今日
          </button>
        )}
        <button className="btn-icon" aria-label="次の日" onClick={() => select(addDays(date, 1))}>
          <Icon path="M9 6l6 6-6 6" />
        </button>
      </header>
      <ErrorText error={error} />
      {!day && !error && <Skeleton />}
      {data && day && (
        // 古い内容をもとに記録や変更をしないよう、最新が届くまでは見るだけにする
        <div
          className="flex grow flex-col gap-2 md:gap-4 lg:grid lg:grid-cols-[2fr_3fr]"
          inert={data.stored}
        >
          <div className="grid content-start gap-2 md:gap-4">
            <WeekStrip days={data.days} date={date} onSelect={select} onSwipe={setDate} />
            <Progress day={day} goals={data.goals} weekMinutes={weekMinutes} />
          </div>

          <div className="flex min-w-0 grow flex-col gap-2 md:gap-4">
            <section className="panel relative z-10 flex grow flex-col py-2">
              <header className="flex items-center gap-2">
                <h2 className="shrink-0 font-bold">
                  運動{day.workouts.length > 1 && ` ${day.workouts.length}件`}
                </h2>
                <div className="min-w-0 flex-1">
                  <Calendar key={date} date={date} />
                </div>
                <Menu
                  label="運動の追加と相談"
                  icon="M12 5v14M5 12h14"
                  items={[
                    { label: "運動を追加する", onSelect: () => setDialog("add") },
                    { label: "Muse に相談する", onSelect: () => setDialog("muse") },
                  ]}
                />
              </header>
              {/* 残りの高さに収め、入りきらない運動だけをこの中でスクロールする */}
              <div className="-mx-4 h-0 min-h-28 grow touch-pan-y px-4 short:min-h-20 divide-y divide-line overflow-y-auto">
                {day.workouts.length === 0 && (
                  <p className="py-2 text-sm text-sub">
                    まだありません。＋から追加するか、Muse に提案してもらってください。
                  </p>
                )}
                {day.workouts.map((w) => (
                  <WorkoutRow key={w.id} workout={w} only={day.workouts.length === 1} />
                ))}
              </div>
            </section>
            <div className="grid grid-cols-2 gap-2 md:gap-4">
              <Meals key={`meals-${date}`} day={day} status={data.housekeeper} />
              <HealthTile key={`health-${date}`} day={day} />
            </div>
            <AddWorkout
              key={date}
              date={date}
              open={dialog === "add"}
              onClose={() => setDialog(null)}
            />
            <MuseExchange
              data={data}
              date={date}
              open={dialog === "muse"}
              onClose={() => setDialog(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
