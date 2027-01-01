import { useState } from "react";

import type { Day, Goals } from "../shared/schema.ts";
import { formatDate, today, useAction, useDays, weekOf } from "./api.ts";
import { Chart } from "./Chart.tsx";
import { ErrorText } from "./ErrorText.tsx";
import { ICON } from "./icons.ts";
import { markUnsaved } from "./swipe.ts";
import { showToast } from "./toast.ts";
import { CountUp, Icon, Metric, Modal, Ring, Tile } from "./ui.tsx";

const FIELDS = [
  {
    name: "intake_kcal",
    icon: ICON.meal,
    short: "食べる",
    unit: "kcal",
    label: "食べる量（1日 kcal）",
    min: 500,
    max: 10_000,
    step: 1,
  },
  {
    name: "protein_g",
    icon: ICON.protein,
    short: "たんぱく質",
    unit: "g",
    label: "たんぱく質（1日 g）",
    min: 1,
    max: 500,
    step: 1,
  },
  {
    name: "steps",
    icon: ICON.steps,
    short: "1日の歩数",
    unit: "歩",
    label: "歩数（1日）",
    min: 100,
    max: 100_000,
    step: 1,
  },
  {
    name: "weekly_minutes",
    icon: ICON.time,
    short: "週の運動",
    unit: "分",
    label: "運動（1週間の分）",
    min: 1,
    max: 5000,
    step: 1,
  },
  {
    name: "weight_kg",
    icon: ICON.weight,
    short: "体重",
    unit: "kg",
    label: "体重（kg）",
    min: 20,
    max: 400,
    step: 0.1,
  },
] as const;

type Field = (typeof FIELDS)[number];

const eatenOf = (day: Day) => day.meals.filter((m) => m.portion > 0);
/** 食べたのに 1 つも推定されていない日は、0 ではなく「分からない」とする */
const intakeOf = (day: Day) =>
  eatenOf(day).length > 0 && eatenOf(day).every((m) => m.kcal === null) ? null : day.intake_kcal;
const proteinOf = (day: Day) =>
  eatenOf(day).length > 0 && eatenOf(day).every((m) => m.protein_g === null)
    ? null
    : day.intake_protein_g;
const doneOf = (day: Day) => day.workouts.filter((w) => w.status === "done");
const minutesOf = (day: Day) => doneOf(day).reduce((sum, w) => sum + w.minutes, 0);

/** 輪を押すと開くシートの中で、その目標だけを決める */
const GoalField = ({
  field,
  goals,
  onSaved,
}: {
  field: Field;
  goals: Goals;
  onSaved: () => void;
}) => {
  const save = useAction("putGoals");
  return (
    <form
      className="grid grid-cols-[1fr_auto] items-end gap-2 narrow:grid-cols-1"
      onSubmit={(e) => {
        e.preventDefault();
        const value = new FormData(e.currentTarget).get("goal");
        save.mutate(
          { ...goals, [field.name]: value ? Number(value) : null },
          {
            onSuccess: () => {
              onSaved();
              showToast(value ? "目標を保存しました" : "目標をなしにしました");
            },
          },
        );
      }}
    >
      <label className="grid gap-2 text-xs text-sub">
        目標: {field.label}。空欄なら目標なし
        <input
          className="field text-ink"
          name="goal"
          type="number"
          inputMode="numeric"
          min={field.min}
          max={field.max}
          step={field.step}
          defaultValue={goals[field.name] ?? ""}
        />
      </label>
      <button className="btn-primary" disabled={save.isPending}>
        目標を保存
      </button>
      <div className="col-span-full">
        <ErrorText error={save.error} />
      </div>
    </form>
  );
};

const GAUGES = [
  {
    name: "intake_kcal",
    label: "食べた",
    unit: "kcal",
    of: intakeOf,
    help: "作った料理は1人前食べたとみなします。量は「食事」で直せます。kcal は Muse が推定します。",
  },
  {
    name: "protein_g",
    label: "たんぱく質",
    unit: "g",
    of: proteinOf,
    help: "Muse が推定した、食べた分の合計です。",
  },
  {
    name: "steps",
    label: "歩数",
    unit: "歩",
    of: (day: Day) => day.health?.steps ?? null,
    help: "ヘルスケアから届いた合計です。違うときは「体調」で直せます。",
  },
  {
    name: "weekly_minutes",
    label: "週の運動",
    unit: "分",
    of: minutesOf,
    help: "月曜から日曜までに実施した運動の合計です。グラフは日ごとの分です。",
  },
] as const;

/** 目標までの割合の輪。押すと、日ごとの値と目標が開く */
const Gauge = ({
  gauge,
  value,
  goals,
  days,
}: {
  gauge: (typeof GAUGES)[number];
  value: number | null;
  goals: Goals;
  days: Day[];
}) => {
  const [open, setOpen] = useState(false);
  const { name, label, unit, help } = gauge;
  const goal = goals[name];
  const field = FIELDS.find((f) => f.name === name);
  const reached = goal !== null && value !== null && value >= goal;
  const over = name === "intake_kcal" && reached ? value - goal : 0;
  const status = reached
    ? over > 0
      ? `${over.toLocaleString()} 超過`
      : "達成"
    : goal === null
      ? "目標なし"
      : `/ ${goal.toLocaleString()}`;
  return (
    <div className="grid min-w-0">
      <button
        type="button"
        className="grid content-start justify-items-center rounded-2xl text-center transition duration-300 ease-spring active:scale-95 lg:gap-2"
        onClick={() => setOpen(true)}
      >
        <span className="text-xs font-semibold lg:text-sm">{label}</span>
        <span className="@container grid w-full max-w-36">
          <Ring ratio={goal === null ? 0 : (value ?? 0) / goal}>
            {field && (
              <span className="grid justify-items-center text-accent">
                <Icon small path={field.icon} />
              </span>
            )}
            <span
              // 5桁になると、スマホの輪からはみ出す。文字を大きくしたときは、輪の幅までにする
              className={`num block leading-tight font-bold lg:text-[length:min(1.5rem,22cqw)] ${(value ?? 0) >= 10_000 ? "text-[length:min(0.875rem,22cqw)]" : "text-[length:min(1rem,28cqw)]"}`}
            >
              {value === null ? "—" : <CountUp value={value} />}
            </span>
            <span className="block text-unit text-sub">{unit}</span>
          </Ring>
        </span>
        <span className={`text-xs ${reached ? "font-bold text-accent" : "text-sub"}`}>
          {status}
        </span>
      </button>
      <Modal title={label} open={open} onClose={() => setOpen(false)}>
        {open && (
          <>
            <Chart
              title={label}
              unit={unit}
              kind="bar"
              note={name === "weekly_minutes" ? `この週の合計 ${value ?? 0}分` : undefined}
              points={days.map((d) => ({
                label: formatDate(d.date),
                value: d.date > today() ? null : gauge.of(d),
              }))}
              goal={name === "weekly_minutes" ? null : goal}
            />
            <p className="text-body text-sub">{help}</p>
            {field && <GoalField field={field} goals={goals} onSaved={() => setOpen(false)} />}
          </>
        )}
      </Modal>
    </div>
  );
};

/** 運動の消費。推定していない分を 0 と見せない */
const burnedText = (day: Day) => {
  const done = doneOf(day);
  const unknown = done.filter((w) => w.kcal === null).length;
  if (done.length === 0) return "この日の運動の記録はまだありません";
  if (unknown === done.length) return "運動の消費は未推定";
  return `運動で ${day.burned_kcal.toLocaleString()}kcal 消費${unknown > 0 ? `＋未推定${unknown}件` : ""}`;
};

export const Progress = ({
  date,
  days,
  day,
  goals,
}: {
  date: string;
  days: Day[];
  day: Day;
  goals: Goals;
}) => {
  const active = day.health?.active_kcal ?? null;
  const week = days.filter((d) => weekOf(date).includes(d.date));
  const recent = days.filter((d) => d.date <= date).slice(-7);
  return (
    <section aria-label="目標の進み具合" className="panel grid gap-2 short:py-2 lg:gap-4">
      <div className="grid grid-cols-4 gap-2 narrow:grid-cols-2 lg:grid-cols-2 lg:gap-4">
        {GAUGES.map((g) => (
          <Gauge
            key={g.name}
            gauge={g}
            goals={goals}
            value={
              g.name === "weekly_minutes"
                ? week.reduce((sum, d) => sum + minutesOf(d), 0)
                : g.of(day)
            }
            days={g.name === "weekly_minutes" ? week : recent}
          />
        ))}
      </div>
      <p className="flex items-center gap-2 text-note text-sub short:sr-only">
        <Icon small path={ICON.burn} />
        <span className="min-w-0 truncate @max-[20rem]:whitespace-normal lg:whitespace-normal">
          {[
            burnedText(day),
            active !== null && `活動全体 ${active.toLocaleString()}kcal`,
            day.unestimated_meals > 0 && `未推定の食事 ${day.unestimated_meals}品`,
          ]
            .filter(Boolean)
            .join("・")}
        </span>
      </p>
    </section>
  );
};

export const GoalsForm = () => {
  const { data, error } = useDays(today());
  const save = useAction("putGoals");
  const set = FIELDS.filter((f) => (data?.goals[f.name] ?? null) !== null);
  return (
    <Tile
      title="目標"
      icon={ICON.goal}
      summary={
        set.length === 0 ? (
          <span className="text-sm text-sub">まだ決めていません</span>
        ) : (
          <span className="grid w-full grid-cols-2 gap-x-4 gap-y-2 pt-2 narrow:grid-cols-1">
            {set.map((f) => (
              <Metric
                key={f.name}
                icon={f.icon}
                label={f.short}
                value={data?.goals[f.name]?.toLocaleString()}
                unit={f.unit}
              />
            ))}
          </span>
        )
      }
    >
      <p className="text-body text-sub">
        決めた項目だけ「今日」と「記録」に進み具合が出ます。Muse も提案の前に読みます。
        空欄の項目は、目標なしになります。
      </p>
      <ErrorText error={error} />
      {data && !data.stored && (
        <form
          key={JSON.stringify(data.goals)}
          className="grid grid-cols-2 items-end gap-4 narrow:grid-cols-1"
          onChange={markUnsaved}
          onSubmit={(e) => {
            e.preventDefault();
            const target = e.currentTarget;
            // 保存後の読み直しでフォームが作り直されても閉じられるよう、先に控える
            const dialog = target.closest("dialog");
            const form = new FormData(target);
            const num = (name: keyof Goals) => (form.get(name) ? Number(form.get(name)) : null);
            save.mutate(
              {
                intake_kcal: num("intake_kcal"),
                protein_g: num("protein_g"),
                steps: num("steps"),
                weekly_minutes: num("weekly_minutes"),
                weight_kg: num("weight_kg"),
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
          {FIELDS.map((f) => (
            <label key={f.name} className="grid gap-2 text-xs text-sub">
              <span className="with-icon justify-start">
                <Icon small path={f.icon} />
                {f.label}
              </span>
              <input
                className="field text-ink"
                name={f.name}
                type="number"
                inputMode={f.step < 1 ? "decimal" : "numeric"}
                min={f.min}
                max={f.max}
                step={f.step}
                defaultValue={data.goals[f.name] ?? ""}
              />
            </label>
          ))}
          <button className="btn" disabled={save.isPending}>
            目標を保存
          </button>
          <div className="col-span-full">
            <ErrorText error={save.error} />
          </div>
        </form>
      )}
    </Tile>
  );
};
