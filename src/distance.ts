import type { Exercise } from "../shared/schema.ts";
import { findHowTo } from "./howto.ts";

/** 「3km」「5.5キロ」など。時速・ペース・幅のある書き方は、直す対象にしない */
const DISTANCE =
  /(?<![\d.〜~～-]|時速\s*)(\d+(?:\.\d+)?)\s*(?:km|㎞|キロ)(?!\s*(?:[/／h]|あたり|ごと|毎|グラム))/i;

/** Muse の提案では、距離は種目の note に文字で入っている */
export const distanceOf = (text: string | null | undefined): number | null => {
  const match = text?.match(DISTANCE);
  return match ? Number(match[1]) : null;
};

/** 文の中の距離だけを置き換える。無ければ先頭に足し、null なら消す */
export const withDistance = (text: string | null | undefined, km: number | null): string | null => {
  const label = km ? `${Number(km.toFixed(2))}km` : "";
  const before = text ?? "";
  const after = DISTANCE.test(before) ? before.replace(DISTANCE, label) : `${label} ${before}`;
  return after.trim() || null;
};

const NAMES = ["ランニング", "ウォーキング", "サイクリング", "ハイキング", "水泳"];

/** 距離の入力欄を出す種目 */
export const usesDistance = (e: Exercise | undefined) => {
  if (!e) return false;
  if (distanceOf(e.note) !== null) return true;
  const found = findHowTo(e.name);
  return NAMES.includes(found?.exact ? found.howTo.name : e.name);
};

/** 「ランニング3km」のような題名を、直した距離にそろえる。変わらなければ undefined */
export const retitle = (
  title: string,
  before: Exercise[],
  after: Exercise[],
): string | undefined => {
  const old = distanceOf(title);
  const source = old && before.find((e) => distanceOf(e.note) === old);
  const next = source && distanceOf(after.find((e) => e.name === source.name)?.note);
  return next && next !== old ? (withDistance(title, next) ?? undefined) : undefined;
};
