import type { GROUPS } from "./howto.ts";

export const MUSCLES = [
  "neck",
  "shoulders",
  "chest",
  "armsFront",
  "forearms",
  "armsBack",
  "abs",
  "obliques",
  "upperBack",
  "lats",
  "lowerBack",
  "glutes",
  "quads",
  "hamstrings",
  "innerThighs",
  "calves",
  "shins",
] as const;

export type Muscle = (typeof MUSCLES)[number];
export type MuscleLevel = 0 | 1 | 2 | 3;
export type MuscleLevels = Partial<Record<Muscle, MuscleLevel>>;

type Group = (typeof GROUPS)[number];

const TARGET_MAP: Record<string, readonly Muscle[]> = {
  首: ["neck"],
  肩: ["shoulders"],
  肩の横: ["shoulders"],
  肩の後ろ: ["shoulders", "upperBack"],
  胸: ["chest"],
  力こぶ: ["armsFront"],
  手首: ["forearms"],
  前腕: ["forearms"],
  二の腕: ["armsBack"],
  二の腕の裏: ["armsBack"],
  お腹: ["abs"],
  お腹の上側: ["abs"],
  お腹の下側: ["abs"],
  お腹の奥: ["abs"],
  わき腹: ["obliques"],
  体幹: ["abs", "obliques", "lowerBack"],
  背中: ["upperBack", "lats"],
  腰: ["lowerBack"],
  腰まわり: ["lowerBack"],
  お尻: ["glutes"],
  お尻の横: ["glutes"],
  太もも: ["quads", "hamstrings"],
  太ももの前: ["quads"],
  太もも前: ["quads"],
  太ももの付け根: ["quads"],
  股関節: ["quads"],
  太ももの裏: ["hamstrings"],
  内もも: ["innerThighs"],
  脚: ["quads", "hamstrings", "calves", "shins"],
  ふくらはぎ: ["calves"],
  すね: ["shins"],
};

const WHOLE_BODY_TOKENS = new Set(["全身", "心肺"]);

const GROUP_MAP: Partial<Record<Group, readonly Muscle[]>> = {
  下半身: ["glutes", "quads", "hamstrings", "innerThighs", "calves", "shins"],
  "胸・肩・腕": ["chest", "shoulders", "armsFront", "forearms", "armsBack"],
  背中: ["upperBack", "lats", "lowerBack"],
  お腹: ["abs", "obliques"],
};

/** howto.ts の target 文字列から、塗る部位と濃さ（1〜3）を返す */
export const musclesFromTarget = (target: string): MuscleLevels => {
  const levels: MuscleLevels = {};
  for (const raw of target.split("・")) {
    const token = raw.trim();
    if (WHOLE_BODY_TOKENS.has(token)) {
      for (const muscle of MUSCLES) {
        if (!levels[muscle]) levels[muscle] = 1;
      }
      continue;
    }
    const matched = TARGET_MAP[token];
    if (matched) {
      for (const muscle of matched) {
        levels[muscle] = 3;
      }
    }
  }
  return levels;
};

/** 部位グループごとのセット数から、各部位の濃さ（0〜3）を返す */
export const musclesFromGroups = (
  rows: readonly { group: string; sets: number }[],
): MuscleLevels => {
  const mapped = rows.filter((r): r is { group: Group; sets: number } => r.group in GROUP_MAP);
  const max = Math.max(0, ...mapped.map((r) => r.sets));
  if (max === 0) return {};
  const levels: MuscleLevels = {};
  for (const { group, sets } of mapped) {
    if (sets <= 0) continue;
    const ratio = sets / max;
    const level: MuscleLevel = ratio <= 1 / 3 ? 1 : ratio <= 2 / 3 ? 2 : 3;
    for (const muscle of GROUP_MAP[group] ?? []) {
      const current = levels[muscle] ?? 0;
      if (level > current) levels[muscle] = level;
    }
  }
  return levels;
};
