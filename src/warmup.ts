import type { Exercise } from "../shared/schema.ts";
import { type Group, type GuideItem, selectByGroup } from "./cooldown.ts";
import { findHowTo } from "./howto.ts";

/** 部位ごとの準備運動の候補（上から優先）。体を動かしながら温める、器具も跳ぶ動きも無い種目だけ */
export const WARMUP_BY_GROUP: Record<Group, readonly string[]> = {
  下半身: ["その場足踏み", "ヒップリフト", "ステップジャック"],
  "胸・肩・腕": ["腕回し", "インチワーム", "猫と牛のポーズ"],
  背中: ["猫と牛のポーズ", "腕回し", "バードドッグ"],
  お腹: ["猫と牛のポーズ", "バードドッグ", "その場足踏み"],
  "有酸素・ストレッチ": ["その場足踏み", "ステップジャック", "腕回し", "インチワーム"],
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
