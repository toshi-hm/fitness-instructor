import { type ReactNode, useState } from "react";

import type { Day, Exercise } from "../shared/schema.ts";
import { formatDate, useHistory, useRecentDays } from "./api.ts";
import { Chart } from "./Chart.tsx";
import { ErrorText } from "./ErrorText.tsx";
import { Accordion, CountUp, Segmented, Skeleton } from "./ui.tsx";

const PERIODS = [7, 30, 90] as const;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[], digits = 0) =>
  values.length === 0 ? null : Number((sum(values) / values.length).toFixed(digits));

const minutesOf = (d: Day) =>
  sum(d.workouts.filter((w) => w.status === "done").map((w) => w.minutes));

/** 90 日の棒は細すぎて読めないので、週ごとにまとめる。7 日に満たない最初の週は合計が比べられないので除く */
const bucket = (days: Day[]) => {
  if (days.length <= 31) return days.map((d) => ({ label: formatDate(d.date), days: [d] }));
  const weeks = [];
  for (let end = days.length; end >= 7; end -= 7) {
    const week = days.slice(end - 7, end);
    weeks.unshift({ label: `${formatDate(week[0]?.date ?? "")}〜`, days: week });
  }
  return weeks;
};

const Summary = ({ days, goalWeight }: { days: Day[]; goalWeight: number | null }) => {
  const done = days.flatMap((d) => d.workouts.filter((w) => w.status === "done"));
  const weights = days.flatMap((d) => d.health?.weight_kg ?? []);
  const first = weights[0];
  const last = weights.at(-1);
  const change = first !== undefined && last !== undefined ? last - first : null;
  const sleep = mean(
    days.flatMap((d) => d.health?.sleep_hours ?? []),
    1,
  );
  const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
  const items: [string, ReactNode, string][] = [
    ["運動", <CountUp value={done.length} />, "回"],
    ["運動時間", <CountUp value={sum(done.map((w) => w.minutes))} />, "分"],
    ["体重の変化", change === null ? "—" : signed(change), "kg"],
    goalWeight !== null && last !== undefined
      ? ["目標体重まで", signed(goalWeight - last), "kg"]
      : ["平均の睡眠", sleep === null ? "—" : `${sleep}`, "時間"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {items.map(([label, value, unit]) => (
        <div key={label} className="panel">
          <dt className="text-xs text-sub">{label}</dt>
          <dd>
            <span className="num text-3xl font-bold">{value}</span>
            <span className="pl-2 text-xs text-sub">{unit}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
};

const METRICS = [
  { key: "weight_kg", label: "重量", unit: "kg" },
  { key: "reps", label: "回数", unit: "回" },
  { key: "minutes", label: "時間", unit: "分" },
] as const;

/** 種目ごとの伸び。期間の切り替えとは関係なく、記録のある回をすべて並べる */
const ExerciseProgress = () => {
  const { data: history = [], error } = useHistory();
  const [selected, setSelected] = useState("");
  const all = history.flatMap((w) =>
    w.exercises.map((e): Exercise & { date: string } => ({ ...e, date: w.date })),
  );
  const count = (name: string) => all.filter((e) => e.name === name).length;
  const names = [...new Set(all.map((e) => e.name))].sort((a, b) => count(b) - count(a));
  const name = names.includes(selected) ? selected : names[0];
  if (name === undefined) return <ErrorText error={error} />;
  const rows = all.filter((e) => e.name === name).toReversed();
  const metric = METRICS.find((m) => rows.some((r) => r[m.key])) ?? METRICS[0];
  const best = Math.max(...rows.map((r) => r[metric.key] ?? 0));
  return (
    <section className="grid content-start gap-2">
      <label className="grid gap-2 text-sm font-semibold">
        種目の伸び
        <select
          className="field font-normal"
          value={name}
          onChange={(e) => setSelected(e.target.value)}
        >
          {names.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <Chart
        key={name}
        title={metric.label}
        unit={metric.unit}
        kind="line"
        note={best > 0 ? `これまでの最高 ${best}${metric.unit}` : undefined}
        points={rows.map((r) => ({ label: formatDate(r.date), value: r[metric.key] ?? null }))}
      />
    </section>
  );
};

export const Records = () => {
  const [length, setLength] = useState<(typeof PERIODS)[number]>(30);
  const { days, goals, mealsFailed, error } = useRecentDays(length);
  const buckets = bucket(days ?? []);
  const weekly = length === 90;
  const weights = days?.map((d) => d.health?.weight_kg ?? null) ?? [];
  const average = (pick: (d: Day) => number | null | undefined, digits = 0) =>
    buckets.map((b) => ({
      label: b.label,
      value: mean(
        b.days.flatMap((d) => pick(d) ?? []),
        digits,
      ),
    }));
  return (
    <div className="grid gap-4">
      <div className="md:max-w-sm">
        <Segmented
          legend="期間"
          hideLegend
          name="period"
          options={PERIODS.map((p) => ({ value: String(p), label: `${p}日` }))}
          defaultValue={String(length)}
          onChange={(value) => setLength(PERIODS.find((p) => String(p) === value) ?? 30)}
        />
      </div>
      <ErrorText error={error} />
      {!days && !error && <Skeleton />}
      {mealsFailed && (
        <p role="alert" className="text-sm text-alert">
          献立を取得できない期間があり、その「食べた」は表示できません。
        </p>
      )}
      {days && goals && (
        <>
          <Summary days={days} goalWeight={goals.weight_kg} />
          <div key={length} className="grid gap-4 lg:grid-cols-2">
            <Chart
              title="体重"
              unit="kg"
              kind="line"
              note="点は測定値、線は直近7日の平均"
              points={days.map((d, i) => ({
                label: formatDate(d.date),
                value: weights[i] ?? null,
              }))}
              trend={weights.map((w, i) =>
                w === null
                  ? null
                  : mean(
                      weights.slice(Math.max(0, i - 6), i + 1).flatMap((v) => v ?? []),
                      2,
                    ),
              )}
              goal={goals.weight_kg}
            />
            <Chart
              title="運動時間"
              unit="分"
              kind="bar"
              note={weekly ? "週ごとの合計" : undefined}
              points={buckets.map((b) => ({ label: b.label, value: sum(b.days.map(minutesOf)) }))}
              goal={weekly ? goals.weekly_minutes : null}
            />
            <Chart
              title="歩数"
              unit="歩"
              kind="bar"
              note={weekly ? "週ごとの1日平均" : undefined}
              points={average((d) => d.health?.steps)}
              goal={goals.steps}
            />
            <Chart
              title="睡眠"
              unit="時間"
              kind="bar"
              note={weekly ? "週ごとの1日平均" : undefined}
              points={average((d) => d.health?.sleep_hours, 1)}
            />
            <Chart
              title="食べた"
              unit="kcal"
              kind="bar"
              note={`${weekly ? "週ごとの1日平均。" : ""}未推定の食事は含みません`}
              points={average((d) =>
                d.meals.some((m) => m.portion > 0 && m.kcal !== null) ? d.intake_kcal : null,
              )}
              goal={goals.intake_kcal}
            />
            <ExerciseProgress />
          </div>
          <Accordion title="日ごとの表" className="panel">
            <div className="overflow-x-auto" data-swipe="off">
              <table className="w-full text-right text-sm whitespace-nowrap tabular-nums">
                <thead className="text-xs text-sub">
                  <tr>
                    {["日付", "体重", "睡眠", "体調", "歩数", "食べた", "動いた"].map((label) => (
                      <th
                        key={label}
                        scope="col"
                        className="px-2 py-2 font-semibold first:text-left"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {days.toReversed().map((d) => (
                    <tr key={d.date}>
                      <th scope="row" className="px-2 py-2 text-left font-semibold">
                        {formatDate(d.date)}
                      </th>
                      <td className="px-2">{d.health?.weight_kg?.toFixed(1) ?? "—"}</td>
                      <td className="px-2">{d.health?.sleep_hours ?? "—"}</td>
                      <td className="px-2">{d.health?.condition ?? "—"}</td>
                      <td className="px-2">{d.health?.steps?.toLocaleString() ?? "—"}</td>
                      <td className="px-2">
                        {d.meals.some((m) => m.portion > 0 && m.kcal !== null)
                          ? `${d.intake_kcal.toLocaleString()}${d.unestimated_meals > 0 ? "+" : ""}`
                          : "—"}
                      </td>
                      <td className="px-2">{d.burned_kcal.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="pt-2 text-xs text-sub">
                単位は kg・時間・kcal。「+」は、kcal が未推定の食事が他にある日です。
              </p>
            </div>
          </Accordion>
        </>
      )}
    </div>
  );
};
