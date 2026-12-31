import { z } from "zod";

import { HttpError } from "./env.ts";
import { watchWorkoutsSchema } from "./watch.ts";

const DAY = 86_400_000;
const JST = 9 * 3_600_000;

/** ショートカットは値を「数値・文字列・改行区切り・配列」のどれでも送りうるので、行の配列にそろえる */
const rawLines = z
  .union([z.string(), z.number(), z.array(z.union([z.string(), z.number()])).max(2000)])
  .nullish()
  .transform((value) =>
    [value ?? []]
      .flat()
      .flatMap((v) => String(v).split("\n"))
      .map((v) => v.trim()),
  );

export const healthkitSchema = z.strictObject({
  date: z.iso.date().optional(),
  /** 検索した日数。指定すると、抜けた過去の日もまとめて埋める */
  days: z.coerce.number().int().min(2).max(31).optional(),
  weight_kg: rawLines,
  weight_date: rawLines,
  body_fat_pct: rawLines,
  body_fat_date: rawLines,
  bmi: rawLines,
  bmi_date: rawLines,
  lean_mass_kg: rawLines,
  lean_mass_date: rawLines,
  heart_rate: rawLines,
  heart_rate_date: rawLines,
  bmr_kcal: rawLines,
  bmr_date: rawLines,
  steps: rawLines,
  steps_date: rawLines,
  active_kcal: rawLines,
  active_date: rawLines,
  sleep_start: rawLines,
  sleep_end: rawLines,
  sleep_value: rawLines,
  workouts: watchWorkoutsSchema,
});

const AWAKE = /bed|awake|ベッド|就寝|覚/i;
const ASLEEP = /sleep|core|deep|rem|睡眠|コア|深い|レム/i;

type Input = z.output<typeof healthkitSchema>;
interface Patch {
  weight_kg?: number;
  body_fat_pct?: number;
  bmi?: number;
  lean_mass_kg?: number;
  heart_rate?: number;
  bmr_kcal?: number;
  sleep_hours?: number;
  steps?: number;
  active_kcal?: number;
}

/** 時差の無い日時や日付だけの値を通すと、時刻が黙ってずれる */
const parseTime = (text = "") =>
  /T.*(Z|[+-]\d{2}:?\d{2})$/.test(text) ? Date.parse(text) : Number.NaN;

const dayOf = (time: number) => new Date(time + JST).toISOString().slice(0, 10);

/** daily は 1 日 1 件の合計。それ以外は 1 日に何度も測るので、最後の値を使う */
const AMOUNTS = [
  { key: "weight_kg", dates: "weight_date", label: "体重", min: 20, max: 400, digits: 1 },
  { key: "body_fat_pct", dates: "body_fat_date", label: "体脂肪率", min: 1, max: 75, digits: 1 },
  { key: "bmi", dates: "bmi_date", label: "BMI", min: 8, max: 80, digits: 1 },
  {
    key: "lean_mass_kg",
    dates: "lean_mass_date",
    label: "除脂肪体重",
    min: 5,
    max: 300,
    digits: 2,
  },
  { key: "heart_rate", dates: "heart_rate_date", label: "心拍数", min: 20, max: 250, digits: 0 },
  { key: "bmr_kcal", dates: "bmr_date", label: "基礎代謝量", min: 300, max: 5000, digits: 0 },
  {
    key: "steps",
    dates: "steps_date",
    label: "歩数",
    min: 1,
    max: 200_000,
    digits: 0,
    daily: true,
  },
  {
    key: "active_kcal",
    dates: "active_date",
    label: "アクティブ",
    min: 0,
    max: 20_000,
    digits: 0,
    daily: true,
  },
] as const;

/** 対応する行の位置は維持し、短い列より後にある余分な空行だけを取り除く */
const trimTrailingPadding = (...columns: string[][]) => {
  const length = Math.min(...columns.map((column) => column.length));
  for (const column of columns) {
    while (column.length > length && column.at(-1) === "") column.pop();
  }
};

/**
 * 日ごとの値を取り出す。データが無い日は空か 0 が届くので、手入力の値を消さないよう未指定として扱う。
 * 読めない値は、ほかの保存を止めずに、届いた値を添えて知らせる
 */
const readAmount = (
  input: Input,
  { key, dates: datesKey, label, min, max, digits, ...rest }: (typeof AMOUNTS)[number],
  from: string,
  today: string,
) => {
  // 日付付きの値は空の行も位置を合わせてから無視する。余分な末尾の改行だけを許す
  const dates = [...input[datesKey]];
  const values = dates.some(Boolean) ? [...input[key]] : input[key].filter(Boolean);
  if (dates.some(Boolean)) {
    trimTrailingPadding(values, dates);
  } else {
    dates.length = 0;
  }
  const found = new Map<string, { time: number; value: number }>();
  const skip = (reason: string, shown = values.join("、")) => ({
    found: new Map<string, { time: number; value: number }>(),
    skipped: `${label}は保存せず（${reason}）: ${shown.slice(0, 40)}`,
  });
  if (dates.length === 0 && values.length > 1) return skip(`値が ${values.length} 件`);
  if (dates.length > 0 && dates.length !== values.length) {
    return skip(`値 ${values.length} 件に日付 ${dates.length} 件`);
  }
  for (const [i, text] of values.entries()) {
    if (!text) continue;
    const time = dates.length > 0 ? parseTime(dates[i]) : 0;
    if (Number.isNaN(time)) return skip("日付が時刻を含む ISO 8601 でない", dates[i]);
    const day = dates.length > 0 ? dayOf(time) : today;
    if (day < from || day > today) continue;
    const value = Number(/^[\d.]+(?:e[+-]?\d+)?/i.exec(text.replaceAll(",", ""))?.[0]);
    if (value === 0) continue;
    if (!(value >= min && value <= max)) return skip(`${min}〜${max} の数値でない`, text);
    const other = found.get(day);
    // 合計が同じ日に複数あれば、日別になっていない
    if (other && "daily" in rest) return skip("同じ日に値が複数");
    if (!other || other.time < time) found.set(day, { time, value: Number(value.toFixed(digits)) });
  }
  return { found, skipped: undefined };
};

const readSleep = (input: Input) => {
  const starts = [...input.sleep_start];
  const ends = [...input.sleep_end];
  const values = [...input.sleep_value];
  trimTrailingPadding(starts, ends, values);
  if (starts.length !== ends.length || starts.length !== values.length) {
    throw new HttpError(400, "睡眠の開始・終了・種類の件数が一致しません");
  }
  const unknown = new Set<string>();
  const spans: [number, number][] = [];
  values.forEach((value, i) => {
    if (!value && !starts[i] && !ends[i]) return;
    if (!value || !starts[i] || !ends[i]) {
      throw new HttpError(400, "睡眠の開始・終了・種類の件数が一致しません");
    }
    if (AWAKE.test(value)) return;
    if (!ASLEEP.test(value)) {
      unknown.add(value);
      return;
    }
    const start = parseTime(starts[i]);
    const end = parseTime(ends[i]);
    if (!(start <= end)) {
      throw new HttpError(400, "睡眠の日時は、時刻を含む ISO 8601 形式にしてください");
    }
    spans.push([start, end]);
  });
  return { spans: spans.sort((a, b) => a[0] - b[0]), unknown: [...unknown] };
};

/** 前日 18 時〜当日 18 時の睡眠時間。Watch と iPhone の記録が重なる分は 1 回だけ数える */
const sleepHours = (spans: [number, number][], date: string) => {
  const to = Date.parse(`${date}T18:00:00+09:00`);
  let total = 0;
  let last = to - DAY;
  for (const [start, end] of spans) {
    total += Math.max(0, Math.min(end, to) - Math.max(start, last));
    last = Math.max(last, end);
  }
  return Math.round(total / 360_000) / 10;
};

/** 届いた値から、保存する日ごとの項目と、iPhone に表示する文を作る */
export const readHealthkit = (input: Input) => {
  const today = input.date ?? dayOf(Date.now());
  // 検索範囲の端の日は途中からの値しか無い。睡眠は前日 18 時から数えるので、もう 1 日除く
  const back = input.days ? input.days - 2 : 0;
  const { spans, unknown } = readSleep(input);
  const amounts = AMOUNTS.map((a) => ({
    key: a.key,
    ...readAmount(input, a, dayOf(Date.parse(today) - back * DAY), today),
  }));
  const days: { date: string; patch: Patch }[] = [];
  for (let i = 0; i <= back; i++) {
    const date = dayOf(Date.parse(today) - i * DAY);
    const patch: Patch = {};
    for (const { key, found } of amounts) {
      const value = found.get(date)?.value;
      if (value) patch[key] = value;
    }
    const hours = sleepHours(spans, date);
    if (hours) patch.sleep_hours = hours;
    if (Object.keys(patch).length > 0) days.push({ date, patch });
  }
  const now = days.find((d) => d.date === today)?.patch;
  const past = days.filter((d) => d.date !== today);
  const saved = [
    now?.weight_kg && `体重 ${now.weight_kg}kg`,
    now?.body_fat_pct && `体脂肪率 ${now.body_fat_pct}%`,
    now?.sleep_hours && `睡眠 ${now.sleep_hours}時間`,
    now?.steps && `歩数 ${now.steps}`,
    now?.active_kcal && `アクティブ ${now.active_kcal}kcal`,
  ].filter(Boolean);
  const message = [
    saved.length > 0 && `${today} に保存: ${saved.join("・")}`,
    past.length > 0 && `過去 ${past.length} 日分も更新（${past.at(-1)?.date} から）`,
    days.length === 0 && "保存できるデータがありません",
    ...amounts.map((a) => a.skipped),
    unknown.length > 0 && `睡眠として数えなかった種類: ${unknown.join("、")}`,
  ]
    .filter(Boolean)
    .join("\n");
  return { days, message };
};
