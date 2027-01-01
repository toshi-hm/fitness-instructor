import type { Day } from "../shared/schema.ts";
import type { WorkoutDay } from "./api.ts";
import { findHowTo } from "./howto.ts";
import { muscleBalance } from "./muscleBalance.ts";

const pad2 = (n: number) => String(n).padStart(2, "0");

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

export const monthOf = (date: string): string => date.slice(0, 7);

/** その月の日数（28〜31） */
export const daysInMonth = (month: string): number => {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year!, m!, 0)).getUTCDate();
};

/** 月を前後へずらす（年またぎにも対応） */
export const shiftMonth = (month: string, delta: number): string => {
  const [year, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(year!, m! - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
};

export const formatMonth = (month: string): string => {
  const [year, m] = month.split("-").map(Number);
  return `${year}年${m}月`;
};

/** 月の集計範囲と、比較する前の月の範囲。今月は今日と同じ日までで比べる */
export const monthRange = (month: string, todayDate: string) => {
  const currentMonth = monthOf(todayDate);
  const isCurrent = month === currentMonth;
  const todayDay = Number(todayDate.slice(8, 10));
  const endDay = isCurrent ? Math.min(todayDay, daysInMonth(month)) : daysInMonth(month);
  const previousMonth = shiftMonth(month, -1);
  const prevEndDay = isCurrent
    ? Math.min(todayDay, daysInMonth(previousMonth))
    : daysInMonth(previousMonth);
  return {
    month,
    from: `${month}-01`,
    to: `${month}-${pad2(endDay)}`,
    isCurrent,
    previousMonth,
    previousFrom: `${previousMonth}-01`,
    previousTo: `${previousMonth}-${pad2(prevEndDay)}`,
  };
};

/** 記録のある最も古い月（運動・体重）。未来の日付や空は無視し、記録がなければ今月 */
export const earliestMonthOf = (
  workoutDays: readonly WorkoutDay[],
  todayDate: string,
  earliestDate: string | null = null,
): string => {
  const current = monthOf(todayDate);
  let min: string | null = null;
  const consider = (date: string | null) => {
    if (!date || date.length < 7) return;
    const m = monthOf(date);
    if (m > current) return;
    if (min === null || m < min) min = m;
  };
  consider(earliestDate);
  for (const d of workoutDays) consider(d.date);
  return min ?? current;
};

/** 全期間の運動日一覧から、選んだ月の日数・合計時間と前月差を出す */
export const monthSummary = (
  workoutDays: readonly WorkoutDay[],
  month: string,
  todayDate: string,
  earliestDate: string | null = null,
) => {
  const range = monthRange(month, todayDate);
  const count = (from: string, to: string) => {
    const rows = workoutDays.filter((d) => d.date >= from && d.date <= to);
    return {
      days: rows.length,
      minutes: rows.reduce((total, d) => total + d.minutes, 0),
    };
  };
  const current = count(range.from, range.to);
  const previous = count(range.previousFrom, range.previousTo);
  const hasBoth = current.days > 0 && previous.days > 0;
  const earliest = earliestMonthOf(workoutDays, todayDate, earliestDate);
  const currentMonth = monthOf(todayDate);
  return {
    range,
    days: current.days,
    minutes: current.minutes,
    daysDiff: hasBoth ? current.days - previous.days : null,
    minutesDiff: hasBoth ? current.minutes - previous.minutes : null,
    canPrev: month > earliest,
    canNext: month < currentMonth,
  };
};

interface ReviewDay {
  date: string;
  workouts: Pick<Day["workouts"][number], "date" | "status" | "exercises">[];
  health: Pick<NonNullable<Day["health"]>, "weight_kg"> | null;
}

/** 月の日ごとの記録から、よくやった種目・鍛えた部位・体重の変化を出す */
export const monthDetail = (days: readonly ReviewDay[], from: string, to: string) => {
  const inRange = days.filter((d) => d.date >= from && d.date <= to);
  const workouts = inRange.flatMap((d) => d.workouts);
  const done = workouts.filter((w) => w.status === "done");

  const counts = new Map<string, { count: number; sets: number }>();
  for (const w of done) {
    for (const e of w.exercises) {
      const hit = findHowTo(e.name);
      const name = hit?.exact ? hit.howTo.name : e.name;
      const prev = counts.get(name) ?? { count: 0, sets: 0 };
      counts.set(name, { count: prev.count + 1, sets: prev.sets + (e.sets ?? 1) });
    }
  }
  const topExercises = [...counts.entries()]
    .map(([name, stat]) => ({ name, ...stat }))
    .sort((a, b) => b.count - a.count || b.sets - a.sets || a.name.localeCompare(b.name, "ja"))
    .slice(0, 5);

  const muscles = muscleBalance(workouts, [], from, to);

  const weights = inRange.flatMap((d) =>
    typeof d.health?.weight_kg === "number" ? [{ date: d.date, kg: d.health.weight_kg }] : [],
  );
  const first = weights[0];
  const last = weights.at(-1);
  const weight =
    first && last
      ? {
          first: { ...first, kg: round(first.kg, 1) },
          last: { ...last, kg: round(last.kg, 1) },
          change: weights.length >= 2 ? round(round(last.kg, 1) - round(first.kg, 1), 1) : null,
        }
      : null;

  return {
    topExercises,
    muscles,
    weight,
  };
};
