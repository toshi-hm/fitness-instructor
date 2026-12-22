import { z } from "zod";

import { HttpError } from "./env.ts";

const DAY = 86_400_000;
const JST = 9 * 3_600_000;

/** ショートカットは値を「数値・文字列・改行区切り・配列」のどれでも送りうるので、行の配列にそろえる */
const lines = z
  .union([z.string(), z.number(), z.array(z.union([z.string(), z.number()])).max(2000)])
  .nullish()
  .transform((value) =>
    [value ?? []]
      .flat()
      .flatMap((v) => String(v).split("\n"))
      .map((v) => v.trim())
      .filter(Boolean),
  );

/**
 * データが無い日は空か 0 が届く。手入力の値を消さないよう、未指定として扱う。
 * 読めない値は、ほかの項目の保存を止めずに、届いた値を添えて知らせる
 */
const amount = (label: string, min: number, max: number) =>
  lines.transform((values): { value?: number; skipped?: string } => {
    if (values.length === 0) return {};
    const value = Number(/^[\d.]+/.exec(values[0]?.replaceAll(",", "") ?? "")?.[0]);
    if (values.length === 1 && value === 0) return {};
    if (values.length === 1 && value >= min && value <= max) return { value };
    const reason = values.length > 1 ? `値が ${values.length} 件` : `${min}〜${max} の数値でない`;
    return { skipped: `${label}は保存せず（${reason}）: ${values.join("、").slice(0, 40)}` };
  });

export const healthkitSchema = z.strictObject({
  date: z.iso.date().optional(),
  weight_kg: amount("体重", 20, 400),
  steps: amount("歩数", 1, 200_000),
  active_kcal: amount("アクティブ", 0, 20_000),
  sleep_start: lines,
  sleep_end: lines,
  sleep_value: lines,
});

const AWAKE = /bed|awake|ベッド|就寝|覚/i;
const ASLEEP = /sleep|core|deep|rem|睡眠|コア|深い|レム/i;

type Input = z.output<typeof healthkitSchema>;

/** 前日 18 時〜当日 18 時の睡眠時間。Watch と iPhone の記録が重なる分は 1 回だけ数える */
const sleepHours = (input: Input, date: string) => {
  const { sleep_start: starts, sleep_end: ends, sleep_value: values } = input;
  if (starts.length !== ends.length || starts.length !== values.length) {
    throw new HttpError(400, "睡眠の開始・終了・種類の件数が一致しません");
  }
  const to = Date.parse(`${date}T18:00:00+09:00`);
  const unknown = new Set<string>();
  const spans: [number, number][] = [];
  values.forEach((value, i) => {
    if (AWAKE.test(value)) return;
    if (!ASLEEP.test(value)) {
      unknown.add(value);
      return;
    }
    // 時差の無い日時や日付だけの値を通すと、睡眠時間が黙ってずれる
    const parse = (text = "") =>
      /T.*(Z|[+-]\d{2}:?\d{2})$/.test(text) ? Date.parse(text) : Number.NaN;
    const start = parse(starts[i]);
    const end = parse(ends[i]);
    if (!(start <= end)) {
      throw new HttpError(400, "睡眠の日時は、時刻を含む ISO 8601 形式にしてください");
    }
    spans.push([Math.max(start, to - DAY), Math.min(end, to)]);
  });
  let total = 0;
  let last = 0;
  for (const [start, end] of spans.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, end - Math.max(start, last));
    last = Math.max(last, end);
  }
  return { hours: Math.round(total / 360_000) / 10, unknown: [...unknown] };
};

/** 届いた値から、保存する項目と、iPhone に表示する文を作る */
export const readHealthkit = (input: Input) => {
  const date = input.date ?? new Date(Date.now() + JST).toISOString().slice(0, 10);
  const { hours, unknown } = sleepHours(input, date);
  const amounts = [input.weight_kg, input.steps, input.active_kcal];
  const [weight_kg, steps, active_kcal] = amounts.map((a) => a.value);
  const patch = {
    ...(weight_kg && { weight_kg: Math.round(weight_kg * 10) / 10 }),
    ...(hours && { sleep_hours: hours }),
    ...(steps && { steps: Math.round(steps) }),
    ...(active_kcal && { active_kcal: Math.round(active_kcal) }),
  };
  const saved = [
    patch.weight_kg && `体重 ${patch.weight_kg}kg`,
    patch.sleep_hours && `睡眠 ${patch.sleep_hours}時間`,
    patch.steps && `歩数 ${patch.steps}`,
    patch.active_kcal && `アクティブ ${patch.active_kcal}kcal`,
  ].filter(Boolean);
  const message = [
    saved.length > 0 ? `${date} に保存: ${saved.join("・")}` : "保存できるデータがありません",
    ...amounts.map((a) => a.skipped),
    unknown.length > 0 && `睡眠として数えなかった種類: ${unknown.join("、")}`,
  ]
    .filter(Boolean)
    .join("\n");
  return { date, patch, message };
};
