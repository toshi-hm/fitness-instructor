import type { Workout } from "../shared/schema.ts";
import { activity } from "./activity.ts";
import { addDays, weekOf, type WorkoutDay } from "./api.ts";
import { ICON } from "./icons.ts";

export type MilestoneKind = "days" | "weeks" | "hours";

export interface MilestoneItem {
  kind: MilestoneKind;
  target: number;
  label: string;
  achievedDate: string | null;
}

export interface MilestoneCategory {
  kind: MilestoneKind;
  title: string;
  icon: string;
  unit: string;
  /** 表示用の現在値（続いた週は今の連続週数、時間は端数を minutes に分ける） */
  current: number;
  /** 合計時間の、1時間に満たない分 */
  minutes?: number;
  /** 次の節目。すべて達成済みなら null */
  next: {
    label: string;
    remainingText: string;
    ratio: number;
  } | null;
  items: MilestoneItem[];
}

export interface MilestoneSummary {
  categories: MilestoneCategory[];
  /** いちばん新しい達成 */
  latest: {
    label: string;
    achievedDate: string;
  } | null;
  /** 次の節目にいちばん近いもの（すべて達成済みなら null） */
  featured: {
    title: string;
    label: string;
    remainingText: string;
    ratio: number;
  } | null;
}

const TARGETS = {
  days: [10, 30, 50, 100, 200],
  weeks: [4, 12, 26, 52],
  hours: [10, 25, 50, 100, 200],
} as const;

const formatRemainingMinutes = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `あと${m}分`;
  if (m === 0) return `あと${h}時間`;
  return `あと${h}時間${m}分`;
};

const dayAchievements = (sortedDates: string[]): Map<number, string> => {
  const map = new Map<number, string>();
  for (const target of TARGETS.days) {
    const date = sortedDates[target - 1];
    if (date) map.set(target, date);
  }
  return map;
};

const weekAchievements = (sortedDates: string[]): Map<number, string> => {
  const firstDateByWeek = new Map<string, string>();
  for (const date of sortedDates) {
    const monday = weekOf(date)[0]!;
    if (!firstDateByWeek.has(monday)) firstDateByWeek.set(monday, date);
  }
  const weeks = [...firstDateByWeek.keys()].sort();
  const map = new Map<number, string>();
  let run = 0;
  let previous = "";
  for (const week of weeks) {
    run = previous && addDays(previous, 7) === week ? run + 1 : 1;
    previous = week;
    const date = firstDateByWeek.get(week)!;
    for (const target of TARGETS.weeks) {
      if (run >= target && !map.has(target)) map.set(target, date);
    }
  }
  return map;
};

const hourAchievements = (minutesByDate: Map<string, number>, sortedDates: string[]) => {
  const map = new Map<number, string>();
  let totalMinutes = 0;
  for (const date of sortedDates) {
    totalMinutes += minutesByDate.get(date) ?? 0;
    for (const target of TARGETS.hours) {
      if (totalMinutes >= target * 60 && !map.has(target)) map.set(target, date);
    }
  }
  return { map, totalMinutes };
};

export const milestones = (days: WorkoutDay[], end: string): MilestoneSummary => {
  const minutesByDate = new Map<string, number>();
  for (const d of days) {
    if (d.date > end) continue;
    minutesByDate.set(d.date, (minutesByDate.get(d.date) ?? 0) + d.minutes);
  }

  const sortedDates = [...minutesByDate.keys()].sort();
  const activeDays = sortedDates.length;
  const { streak } = activity(
    sortedDates.map((date) => ({ date, minutes: minutesByDate.get(date) ?? 0, status: "done" })),
    end,
  );
  const { map: hourMap, totalMinutes } = hourAchievements(minutesByDate, sortedDates);
  const dayMap = dayAchievements(sortedDates);
  const weekMap = weekAchievements(sortedDates);

  const dayItems: MilestoneItem[] = TARGETS.days.map((target) => ({
    kind: "days",
    target,
    label: `${target}日`,
    achievedDate: dayMap.get(target) ?? null,
  }));
  const nextDay = dayItems.find((item) => item.achievedDate === null) ?? null;

  const weekItems: MilestoneItem[] = TARGETS.weeks.map((target) => ({
    kind: "weeks",
    target,
    label: `${target}週`,
    achievedDate: weekMap.get(target) ?? null,
  }));
  const nextWeek = weekItems.find((item) => item.achievedDate === null) ?? null;

  const hourItems: MilestoneItem[] = TARGETS.hours.map((target) => ({
    kind: "hours",
    target,
    label: `${target}時間`,
    achievedDate: hourMap.get(target) ?? null,
  }));
  const nextHour = hourItems.find((item) => item.achievedDate === null) ?? null;

  const categories: MilestoneCategory[] = [
    {
      kind: "days",
      title: "運動した日数",
      icon: ICON.today,
      unit: "日",
      current: activeDays,
      next: nextDay
        ? {
            label: nextDay.label,
            remainingText: `あと${nextDay.target - activeDays}日`,
            ratio: Math.min(1, activeDays / nextDay.target),
          }
        : null,
      items: dayItems,
    },
    {
      kind: "weeks",
      title: "続いた週",
      icon: ICON.repeat,
      unit: "週",
      current: streak,
      next: nextWeek
        ? {
            label: nextWeek.label,
            remainingText: `あと${Math.max(0, nextWeek.target - streak)}週`,
            ratio: Math.min(1, streak / nextWeek.target),
          }
        : null,
      items: weekItems,
    },
    {
      kind: "hours",
      title: "合計時間",
      icon: ICON.time,
      unit: "時間",
      current: Math.floor(totalMinutes / 60),
      minutes: totalMinutes % 60,
      next: nextHour
        ? {
            label: nextHour.label,
            remainingText: formatRemainingMinutes(nextHour.target * 60 - totalMinutes),
            ratio: Math.min(1, totalMinutes / (nextHour.target * 60)),
          }
        : null,
      items: hourItems,
    },
  ];

  const achieved = categories.flatMap((c) =>
    c.items.flatMap((item) =>
      item.achievedDate
        ? [{ label: item.label, target: item.target, achievedDate: item.achievedDate }]
        : [],
    ),
  );
  achieved.sort((a, b) => b.achievedDate.localeCompare(a.achievedDate) || b.target - a.target);
  const latest = achieved[0]
    ? { label: achieved[0].label, achievedDate: achieved[0].achievedDate }
    : null;

  const upcoming = categories.flatMap((c) => (c.next ? [{ title: c.title, ...c.next }] : []));
  upcoming.sort((a, b) => b.ratio - a.ratio);
  const featured = upcoming[0] ?? null;

  return {
    categories,
    latest,
    featured,
  };
};

/** 運動を終えた直後に新しく届いた節目を返す。すでに実施済みなら二重に数えない */
export const newMilestones = (
  days: WorkoutDay[],
  added: Pick<Workout, "date" | "minutes" | "status">,
  end: string,
): MilestoneItem[] => {
  if (added.status === "done") return [];
  const before = milestones(days, end);
  const after = milestones([...days, { date: added.date, minutes: added.minutes }], end);

  const beforeKeys = new Set(
    before.categories.flatMap((c) =>
      c.items.filter((i) => i.achievedDate !== null).map((i) => `${i.kind}:${i.target}`),
    ),
  );
  return after.categories.flatMap((c) =>
    c.items.filter((i) => i.achievedDate !== null && !beforeKeys.has(`${i.kind}:${i.target}`)),
  );
};
