import type { Day } from "../shared/schema.ts";
import { addDays, weekOf } from "./api.ts";

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : null);

interface CompareDay {
  date: string;
  workouts: Pick<Day["workouts"][number], "status" | "minutes">[];
  health: Pick<NonNullable<Day["health"]>, "steps" | "sleep_hours" | "weight_kg"> | null;
}

const round = (value: number | null | undefined, digits: number) =>
  typeof value === "number" ? Math.round(value * 10 ** digits) / 10 ** digits : null;

/** 月曜から同じ曜日まで。途中の歩数を比べないよう、歩数だけは前日までにする。 */
export const weekCompare = (days: CompareDay[], end: string) => {
  const start = weekOf(end)[0] ?? end;
  const previousStart = addDays(start, -7);
  const previousEnd = addDays(end, -7);
  const totals = (from: string, to: string) => {
    const week = days.filter((d) => d.date >= from && d.date <= to);
    const done = week.flatMap((d) => d.workouts.filter((w) => w.status === "done"));
    return [
      done.length || null,
      done.length ? sum(done.map((w) => w.minutes)) : null,
      mean(week.filter((d) => d.date < to).flatMap((d) => d.health?.steps ?? [])),
      mean(week.flatMap((d) => d.health?.sleep_hours ?? [])),
      mean(week.flatMap((d) => d.health?.weight_kg ?? [])),
    ];
  };
  const current = totals(start, end);
  const previous = totals(previousStart, previousEnd);
  const metrics = [
    { label: "運動の回数", unit: "回", digits: 0 },
    { label: "運動時間", unit: "分", digits: 0 },
    { label: "平均の歩数", unit: "歩", digits: 0 },
    { label: "平均の睡眠", unit: "時間", digits: 1 },
    { label: "平均の体重", unit: "kg", digits: 1 },
  ];
  return {
    start,
    end,
    previousStart,
    previousEnd,
    rows: metrics.map((metric, i) => {
      // 表の数字どうしが合うよう、表示の桁に丸めてから差を取る。
      const now = round(current[i], metric.digits);
      const before = round(previous[i], metric.digits);
      return {
        ...metric,
        current: now,
        previous: before,
        difference: now === null || before === null ? null : round(now - before, metric.digits),
      };
    }),
  };
};

export const weekDifference = (value: number | null, digits: number, unit: string) => {
  if (value === null) return "—";
  const rounded = Number(value.toFixed(digits));
  if (rounded === 0) return "±0 変化なし";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toLocaleString("ja-JP", { maximumFractionDigits: digits })}${unit} ${rounded > 0 ? "増加" : "減少"}`;
};
