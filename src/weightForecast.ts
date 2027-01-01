import type { Day } from "../shared/schema.ts";
import { addDays } from "./api.ts";

const WINDOW_DAYS = 28;
const MIN_POINTS = 7;
const MIN_SPAN_DAYS = 14;
const MIN_WEEKLY_KG = 0.1;
const MAX_DAYS = 365;
const ACHIEVED_EPSILON_KG = 0.05;
const RAPID_LOSS_RATIO = 0.01;

export interface WeightDay {
  date: string;
  health: Pick<NonNullable<Day["health"]>, "weight_kg"> | null;
}

export type WeightForecast =
  | { status: "no_goal" }
  | { status: "insufficient"; count: number; spanDays: number }
  | { status: "achieved"; current: number; weeklyRate: number }
  | { status: "flat"; current: number; weeklyRate: number }
  | { status: "opposite"; current: number; weeklyRate: number }
  | { status: "far"; current: number; weeklyRate: number }
  | {
      status: "forecast";
      current: number;
      weeklyRate: number;
      days: number;
      targetDate: string;
      periodLabel: string;
      rapidLoss: boolean;
    };

const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** 日付を「3月上旬ごろ」のように幅を持たせた表現にする */
export const formatApproxPeriod = (targetDate: string, end: string): string => {
  const [yearStr = "", monthStr = "", dayStr = ""] = targetDate.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const part = day <= 10 ? "上旬" : day <= 20 ? "中旬" : "下旬";
  const prefix = year !== Number(end.slice(0, 4)) ? `${year}年` : "";
  return `${prefix}${month}月${part}ごろ`;
};

/** 直近28日の体重に直線を当て、目標体重に届く時期の目安を計算する */
export const weightForecast = (
  days: WeightDay[],
  goalWeight: number | null,
  end: string,
): WeightForecast => {
  if (goalWeight === null) return { status: "no_goal" };

  const start = addDays(end, 1 - WINDOW_DAYS);
  const byDate = new Map<string, number>();
  for (const d of days) {
    const weight = d.health?.weight_kg;
    if (typeof weight === "number" && d.date >= start && d.date <= end) {
      byDate.set(d.date, weight);
    }
  }

  const points = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, y]) => ({ x: dayDiff(end, date), y }));

  const first = points[0];
  const last = points.at(-1);
  const spanDays = first && last ? last.x - first.x : 0;
  if (points.length < MIN_POINTS || spanDays < MIN_SPAN_DAYS || !first) {
    return { status: "insufficient", count: points.length, spanDays };
  }

  const n = points.length;
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    num += dx * (p.y - meanY);
    den += dx * dx;
  }
  const slope = den === 0 ? 0 : num / den;
  // x = 0 が end（今日）なので、切片が今日の推定体重
  const current = meanY - slope * meanX;
  const weeklyRate = slope * 7;
  const startFitted = current + slope * first.x;
  const remaining = goalWeight - current;

  if (
    Math.abs(remaining) < ACHIEVED_EPSILON_KG ||
    (startFitted - goalWeight) * (current - goalWeight) <= 0
  ) {
    return { status: "achieved", current, weeklyRate };
  }

  if (Math.abs(weeklyRate) < MIN_WEEKLY_KG) {
    return { status: "flat", current, weeklyRate };
  }

  if (remaining * weeklyRate < 0) {
    return { status: "opposite", current, weeklyRate };
  }

  const daysNeeded = remaining / slope;
  if (daysNeeded > MAX_DAYS + 1e-9) {
    return { status: "far", current, weeklyRate };
  }

  const roundedDays = Math.round(daysNeeded);
  const targetDate = addDays(end, roundedDays);
  const rapidLoss = weeklyRate < 0 && -weeklyRate > current * RAPID_LOSS_RATIO + 1e-9;

  return {
    status: "forecast",
    current,
    weeklyRate,
    days: roundedDays,
    targetDate,
    periodLabel: formatApproxPeriod(targetDate, end),
    rapidLoss,
  };
};
