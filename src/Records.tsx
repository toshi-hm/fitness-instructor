import { useState } from "react";

import type { Day } from "../shared/schema.ts";
import { formatDate, useRecentDays } from "./api.ts";
import { Chart } from "./Chart.tsx";
import { ErrorText } from "./ErrorText.tsx";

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
  const items = [
    ["運動", `${done.length}`, "回"],
    ["運動時間", sum(done.map((w) => w.minutes)).toLocaleString(), "分"],
    ["体重の変化", change === null ? "—" : signed(change), "kg"],
    goalWeight !== null && last !== undefined
      ? ["目標体重まで", signed(goalWeight - last), "kg"]
      : ["平均の睡眠", sleep === null ? "—" : `${sleep}`, "時間"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-1 sm:grid-cols-4">
      {items.map(([label, value, unit]) => (
        <div key={label}>
          <dt className="text-xs text-sub">{label}</dt>
          <dd>
            <span className="num text-3xl font-bold">{value}</span>
            <span className="ml-1 text-xs text-sub">{unit}</span>
          </dd>
        </div>
      ))}
    </dl>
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
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">記録</h1>
        <fieldset className="grid grid-cols-3 gap-1">
          <legend className="sr-only">期間</legend>
          {PERIODS.map((p) => (
            <label key={p} className="choice px-3">
              <input
                className="sr-only"
                type="radio"
                name="period"
                checked={p === length}
                onChange={() => setLength(p)}
              />
              {p}日
            </label>
          ))}
        </fieldset>
      </header>
      <ErrorText error={error} />
      {!days && !error && <p role="status">読み込み中…</p>}
      {mealsFailed && (
        <p role="alert" className="text-sm text-alert">
          献立を取得できない期間があり、その「食べた」は表示できません。
        </p>
      )}
      {days && goals && (
        <>
          <Summary days={days} goalWeight={goals.weight_kg} />
          <Chart
            title="体重"
            unit="kg"
            kind="line"
            note="点は測定値、線は直近7日の平均"
            points={days.map((d, i) => ({ label: formatDate(d.date), value: weights[i] ?? null }))}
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
          <details className="panel">
            <summary className="cursor-pointer text-sm font-semibold">日ごとの表</summary>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm whitespace-nowrap tabular-nums">
                <thead className="text-xs text-sub">
                  <tr>
                    {["日付", "体重", "睡眠", "体調", "歩数", "食べた", "動いた"].map((label) => (
                      <th
                        key={label}
                        scope="col"
                        className="px-1 py-2 font-semibold first:text-left"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {days.toReversed().map((d) => (
                    <tr key={d.date}>
                      <th scope="row" className="px-1 py-2 text-left font-semibold">
                        {formatDate(d.date)}
                      </th>
                      <td className="px-1">{d.health?.weight_kg?.toFixed(1) ?? "—"}</td>
                      <td className="px-1">{d.health?.sleep_hours ?? "—"}</td>
                      <td className="px-1">{d.health?.condition ?? "—"}</td>
                      <td className="px-1">{d.health?.steps?.toLocaleString() ?? "—"}</td>
                      <td className="px-1">
                        {d.meals.some((m) => m.portion > 0 && m.kcal !== null)
                          ? `${d.intake_kcal.toLocaleString()}${d.unestimated_meals > 0 ? "+" : ""}`
                          : "—"}
                      </td>
                      <td className="px-1">{d.burned_kcal.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-sub">
                単位は kg・時間・kcal。「+」は、kcal が未推定の食事が他にある日です。
              </p>
            </div>
          </details>
        </>
      )}
    </div>
  );
};
