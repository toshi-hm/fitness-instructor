import type { Exercise } from "../shared/schema.ts";
import { findHowTo, type GROUPS, HOW_TO, type HowTo } from "./howto.ts";

export type Group = (typeof GROUPS)[number];

/** howto.ts にあるストレッチ種目（有酸素とは分けて扱う） */
export const STRETCH_NAMES = new Set([
  "太もも裏のストレッチ",
  "太もも前のストレッチ",
  "ふくらはぎのストレッチ",
  "股関節のストレッチ",
  "お尻のストレッチ",
  "猫と牛のポーズ",
  "チャイルドポーズ",
  "コブラのポーズ",
  "肩と胸のストレッチ",
  "首のストレッチ",
  "体側のストレッチ",
  "手首のストレッチ",
  "寝たまま体ひねり",
  "ひざ抱えのポーズ",
]);

/** ストレッチ種目かどうか。別名は正式な名前にして比べ、近い種目の一致は使わない */
export const isStretch = (name: string): boolean => {
  const found = findHowTo(name);
  return Boolean(found?.exact && STRETCH_NAMES.has(found.howTo.name));
};

/** 部位ごとのストレッチ候補（上から優先） */
export const COOLDOWN_BY_GROUP: Record<Group, readonly string[]> = {
  下半身: ["太もも裏のストレッチ", "太もも前のストレッチ", "お尻のストレッチ"],
  "胸・肩・腕": ["肩と胸のストレッチ", "チャイルドポーズ"],
  背中: ["猫と牛のポーズ", "チャイルドポーズ"],
  お腹: ["コブラのポーズ", "猫と牛のポーズ"],
  "有酸素・ストレッチ": ["ふくらはぎのストレッチ", "太もも裏のストレッチ", "股関節のストレッチ"],
};

const MAX_ITEMS = 3;
const GUIDE_SECONDS = 30;
const howToByName = new Map(HOW_TO.map((h) => [h.name, h]));

export interface GuideItem {
  howTo: HowTo;
  seconds: number;
}

/** 種目の部位ごとのセット数に応じて、候補表から重複なく最大3種目選ぶ */
export const selectByGroup = (
  exercises: Pick<Exercise, "name" | "sets">[],
  byGroup: Record<Group, readonly string[]>,
  exclude?: ReadonlySet<string>,
): GuideItem[] => {
  const counts = new Map<Group, number>();
  for (const e of exercises) {
    const howTo = findHowTo(e.name)?.howTo;
    if (!howTo || STRETCH_NAMES.has(howTo.name)) continue;
    counts.set(howTo.group, (counts.get(howTo.group) ?? 0) + (e.sets ?? 1));
  }
  if (counts.size === 0) return [];

  const ranked = [...counts.entries()].toSorted((a, b) => b[1] - a[1]).map(([group]) => group);
  const picked: GuideItem[] = [];
  const seen = new Set<string>();

  for (let round = 0; picked.length < MAX_ITEMS; round++) {
    let added = false;
    for (const group of ranked) {
      const name = byGroup[group][round];
      if (!name) continue;
      added = true;
      if (seen.has(name) || exclude?.has(name)) continue;
      const howTo = howToByName.get(name);
      if (!howTo) continue;
      seen.add(name);
      picked.push({ howTo, seconds: GUIDE_SECONDS });
      if (picked.length >= MAX_ITEMS) break;
    }
    if (!added) break;
  }
  return picked;
};

/** 実際に行った種目の部位に合わせて、運動後のストレッチを最大3種目選ぶ */
export const selectCooldown = (exercises: Pick<Exercise, "name" | "sets">[]): GuideItem[] =>
  selectByGroup(exercises, COOLDOWN_BY_GROUP);
