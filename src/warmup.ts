import type { Exercise } from "../shared/schema.ts";
import { type Group, type GuideItem, selectByGroup } from "./cooldown.ts";
import { findHowTo } from "./howto.ts";

/** 部位ごとの準備運動の候補（上から優先）。体を動かしながら温める、器具なしの種目だけ */
export const WARMUP_BY_GROUP: Record<Group, readonly string[]> = {
  下半身: ["もも上げ", "ヒップリフト", "ジャンピングジャック"],
  "胸・肩・腕": ["インチワーム", "ジャンピングジャック", "猫と牛のポーズ"],
  背中: ["猫と牛のポーズ", "バードドッグ", "インチワーム"],
  お腹: ["バードドッグ", "猫と牛のポーズ", "もも上げ"],
  "有酸素・ストレッチ": ["もも上げ", "ジャンピングジャック", "インチワーム"],
};

/** これから行う種目の部位に合わせて、準備運動を最大3種目選ぶ。これから行う種目自体は除く */
export const selectWarmup = (exercises: Pick<Exercise, "name" | "sets">[]): GuideItem[] => {
  const planned = new Set<string>();
  for (const e of exercises) {
    const name = findHowTo(e.name)?.howTo.name;
    if (name) planned.add(name);
  }
  return selectByGroup(exercises, WARMUP_BY_GROUP, planned);
};
