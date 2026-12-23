import type { Exercise, Workout } from "../shared/schema.ts";
import { findHowTo } from "./howto.ts";
import { muscleBalance } from "./muscleBalance.ts";

export type StrengthGroup = "下半身" | "胸・肩・腕" | "背中" | "お腹";

export interface Menu {
  id: string;
  title: string;
  /** 休憩 90 秒で見積もった分数（ストレッチは休憩なし） */
  minutes: number;
  /** おすすめの判定に使う筋トレの部位 */
  group?: StrengthGroup;
  exercises: Exercise[];
}

export const BODYWEIGHT_MENUS: Menu[] = [
  {
    id: "full-body",
    title: "全身",
    minutes: 15,
    exercises: [
      { name: "スクワット", sets: 2, reps: 12 },
      { name: "腕立て伏せ", sets: 2, reps: 10 },
      { name: "スーパーマン", sets: 2, reps: 12 },
      { name: "プランク", sets: 2, minutes: 0.5 },
    ],
  },
  {
    id: "lower",
    title: "下半身",
    minutes: 21,
    group: "下半身",
    exercises: [
      { name: "スクワット", sets: 3, reps: 12 },
      { name: "バックランジ", sets: 2, reps: 10, note: "左右" },
      { name: "ヒップリフト", sets: 3, reps: 12 },
      { name: "カーフレイズ", sets: 2, reps: 15 },
    ],
  },
  {
    id: "upper-push",
    title: "胸・肩・腕",
    minutes: 17,
    group: "胸・肩・腕",
    exercises: [
      { name: "腕立て伏せ", sets: 3, reps: 10 },
      { name: "パイクプッシュアップ", sets: 2, reps: 8 },
      { name: "ダイヤモンドプッシュアップ", sets: 2, reps: 8 },
      { name: "プランクショルダータップ", sets: 2, reps: 10, note: "左右" },
    ],
  },
  {
    id: "back-core",
    title: "背中とお腹",
    minutes: 22,
    group: "背中",
    exercises: [
      { name: "バックエクステンション", sets: 3, reps: 12 },
      { name: "リバーススノーエンジェル", sets: 2, reps: 12 },
      { name: "うつ伏せのYレイズ", sets: 2, reps: 12 },
      { name: "バードドッグ", sets: 2, reps: 10, note: "左右" },
      { name: "プランク", sets: 2, minutes: 0.5 },
    ],
  },
  {
    id: "core",
    title: "お腹",
    minutes: 16,
    group: "お腹",
    exercises: [
      { name: "クランチ", sets: 2, reps: 15 },
      { name: "デッドバグ", sets: 2, reps: 10, note: "左右" },
      { name: "レッグレイズ", sets: 2, reps: 10 },
      { name: "プランク", sets: 2, minutes: 0.5 },
    ],
  },
  {
    id: "side-glutes",
    title: "わき腹とお尻",
    minutes: 20,
    exercises: [
      { name: "サイドプランクヒップアップ", sets: 2, reps: 10, note: "左右" },
      { name: "ヒールタッチ", sets: 2, reps: 12, note: "左右" },
      { name: "サイドレッグレイズ", sets: 2, reps: 12, note: "左右" },
      { name: "クラムシェル", sets: 2, reps: 12, note: "左右" },
    ],
  },
  {
    id: "gentle",
    title: "やさしい全身",
    minutes: 15,
    exercises: [
      { name: "スクワット", sets: 2, reps: 10 },
      { name: "膝つき腕立て伏せ", sets: 2, reps: 10 },
      { name: "ヒップリフト", sets: 2, reps: 10 },
      { name: "バードドッグ", sets: 2, reps: 8, note: "左右" },
    ],
  },
  {
    id: "cardio",
    title: "心肺を上げる",
    minutes: 14,
    exercises: [
      { name: "ジャンピングジャック", sets: 2, minutes: 0.5 },
      { name: "もも上げ", sets: 2, minutes: 0.5 },
      { name: "マウンテンクライマー", sets: 2, minutes: 0.5 },
      { name: "バーピー", sets: 2, reps: 8 },
    ],
  },
  {
    id: "quiet-cardio",
    title: "静かな有酸素",
    minutes: 16,
    exercises: [
      { name: "その場足踏み", sets: 2, minutes: 0.5 },
      { name: "ステップジャック", sets: 2, minutes: 0.5 },
      { name: "シャドーボクシング", sets: 2, minutes: 0.5 },
      { name: "立ったままニートゥエルボー", sets: 2, reps: 10, note: "左右" },
    ],
  },
  {
    id: "interval",
    title: "インターバル",
    minutes: 6,
    exercises: [
      { name: "ジャンピングジャック", sets: 3, minutes: 20 / 60, note: "休憩20秒" },
      { name: "マウンテンクライマー", sets: 2, minutes: 20 / 60, note: "休憩20秒" },
      { name: "もも上げ", sets: 3, minutes: 20 / 60, note: "休憩20秒" },
      { name: "プランクジャック", sets: 2, minutes: 20 / 60, note: "休憩20秒" },
    ],
  },
  {
    id: "quiet-interval",
    title: "静かなインターバル",
    minutes: 6,
    exercises: [
      { name: "ステップジャック", sets: 2, minutes: 0.5, note: "休憩15秒" },
      { name: "シャドーボクシング", sets: 2, minutes: 0.5, note: "休憩15秒" },
      { name: "その場足踏み", sets: 2, minutes: 0.5, note: "休憩15秒" },
      { name: "プランク", sets: 2, minutes: 0.5, note: "休憩15秒" },
    ],
  },
  {
    id: "single-leg",
    title: "片足で支える下半身",
    minutes: 19,
    exercises: [
      { name: "スプリットスクワット", sets: 2, reps: 10, note: "左右" },
      { name: "片足デッドリフト", sets: 2, reps: 8, note: "左右" },
      { name: "片足ヒップリフト", sets: 2, reps: 10, note: "左右" },
      { name: "片足カーフレイズ", sets: 2, reps: 12, note: "左右" },
    ],
  },
  {
    id: "morning",
    title: "朝の目覚まし",
    minutes: 8,
    exercises: [
      { name: "猫と牛のポーズ", sets: 1, minutes: 0.5 },
      { name: "その場足踏み", sets: 1, minutes: 1 },
      { name: "スクワット", sets: 1, reps: 10 },
      { name: "腕回し", sets: 1, minutes: 0.5 },
      { name: "体側のストレッチ", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
    ],
  },
  {
    id: "posture",
    title: "姿勢を整える",
    minutes: 13,
    exercises: [
      { name: "うつ伏せのYレイズ", sets: 2, reps: 10 },
      { name: "リバーススノーエンジェル", sets: 2, reps: 10 },
      { name: "ヒップリフト", sets: 2, reps: 12 },
      { name: "肩と胸のストレッチ", sets: 2, minutes: 0.5 },
    ],
  },
  {
    id: "brace",
    title: "体幹を支える",
    minutes: 16,
    exercises: [
      { name: "デッドバグ", sets: 2, reps: 8, note: "左右" },
      { name: "ベアプランク", sets: 2, minutes: 0.5 },
      { name: "サイドプランク", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
      { name: "バードドッグ", sets: 2, reps: 8, note: "左右" },
    ],
  },
  {
    id: "chair-break",
    title: "すきま時間（椅子）",
    minutes: 10,
    exercises: [
      { name: "椅子からの立ち上がり", sets: 2, reps: 10 },
      { name: "座ったままひざ伸ばし", sets: 1, reps: 10, note: "左右" },
      { name: "座ったままもも上げ", sets: 1, reps: 10, note: "左右" },
      { name: "首のストレッチ", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
    ],
  },
  {
    id: "bedtime-stretch",
    title: "寝る前のストレッチ",
    minutes: 5,
    exercises: [
      { name: "首のストレッチ", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
      { name: "体側のストレッチ", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
      { name: "手首のストレッチ", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
      { name: "寝たまま体ひねり", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
      { name: "ひざ抱えのポーズ", sets: 1, minutes: 0.5 },
      { name: "チャイルドポーズ", sets: 1, minutes: 0.5 },
    ],
  },
  {
    id: "stretch",
    title: "ストレッチ",
    minutes: 7,
    exercises: [
      { name: "太もも裏のストレッチ", sets: 1, minutes: 0.5 },
      { name: "太もも前のストレッチ", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
      { name: "ふくらはぎのストレッチ", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
      { name: "股関節のストレッチ", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
      { name: "お尻のストレッチ", sets: 2, minutes: 0.5, note: "左右1回ずつ" },
      { name: "猫と牛のポーズ", sets: 1, minutes: 0.5 },
      { name: "コブラのポーズ", sets: 1, minutes: 0.5 },
      { name: "チャイルドポーズ", sets: 1, minutes: 0.5 },
      { name: "肩と胸のストレッチ", sets: 1, minutes: 0.5 },
    ],
  },
];

const GENTLE_MENU = BODYWEIGHT_MENUS.find((m) => m.id === "gentle")!;
/** 一覧での分け方。メニューを足したら、ここにも入れる */
export const MENU_SECTIONS: { title: string; ids: string[] }[] = [
  {
    title: "鍛える部位で選ぶ",
    ids: ["lower", "single-leg", "upper-push", "back-core", "core", "brace", "side-glutes"],
  },
  {
    title: "目的で選ぶ",
    ids: [
      "full-body",
      "gentle",
      "cardio",
      "quiet-cardio",
      "interval",
      "quiet-interval",
      "morning",
      "posture",
      "chair-break",
    ],
  },
  { title: "ストレッチ", ids: ["stretch", "bedtime-stretch"] },
];

const STRETCH_MENU = BODYWEIGHT_MENUS.find((m) => m.id === "stretch")!;
const BEDTIME_STRETCH_MENU = BODYWEIGHT_MENUS.find((m) => m.id === "bedtime-stretch")!;
const GROUP_MENUS = BODYWEIGHT_MENUS.filter(
  (m): m is Menu & { group: StrengthGroup } => m.group !== undefined,
);
const STRENGTH_GROUPS = new Set<string>(GROUP_MENUS.map((m) => m.group));

type Entry = Pick<Workout, "date" | "status" | "exercises"> &
  Partial<Pick<Workout, "title" | "effort">>;

// api.ts の addDays は、読み込むと端末の保存領域も使うので、ここでは使わない
const addDays = (date: string, n: number): string =>
  new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);

/** 毎日行ってもよい軽いメニュー。続けた日数や前日のきつさに数えない */
const LIGHT_TITLES = new Set(
  BODYWEIGHT_MENUS.filter((m) => ["gentle", "morning", "chair-break"].includes(m.id)).map(
    (m) => m.title,
  ),
);

const isStrengthWorkout = (w: Entry): boolean =>
  w.status === "done" &&
  !LIGHT_TITLES.has(w.title ?? "") &&
  w.exercises.some((e) => STRENGTH_GROUPS.has(findHowTo(e.name)?.howTo.group ?? ""));

/** 体調・続けた日数・前日のきつさ・空いている部位を見てメニューを選ぶ */
export const recommendMenu = (
  history: Entry[],
  date: string,
  condition?: number | null,
): { menu: Menu; reason: string } => {
  if (condition === 1) {
    return {
      menu: BEDTIME_STRETCH_MENU,
      reason: "体調が悪い日なので軽めに。無理せず休んでも大丈夫です",
    };
  }
  if (condition === 2) {
    return {
      menu: GENTLE_MENU,
      reason: "体調が低めなので、軽めのメニューにしましょう",
    };
  }

  const strengthWorkouts = history.filter(isStrengthWorkout);
  const strengthDates = new Set(strengthWorkouts.map((w) => w.date));
  const yesterday = addDays(date, -1);
  let streak = 0;
  for (let d = yesterday; strengthDates.has(d); d = addDays(d, -1)) {
    streak += 1;
  }
  if (streak >= 3) {
    return {
      menu: STRETCH_MENU,
      reason: `筋トレが ${streak} 日続いているので、ストレッチで休ませましょう`,
    };
  }

  if (strengthWorkouts.some((w) => w.date === yesterday && w.effort === 3)) {
    return {
      menu: GENTLE_MENU,
      reason: "昨日がきつかったので、やさしい全身にしましょう",
    };
  }

  const balance = muscleBalance([], history, date, date);
  const lastByGroup = new Map(balance.map((b) => [b.group, b.last]));
  const candidates = GROUP_MENUS.map((menu) => ({
    menu,
    last: lastByGroup.get(menu.group) ?? null,
  }));

  if (candidates.every((c) => c.last === null)) {
    return { menu: GENTLE_MENU, reason: "記録が無いので、まずはここから" };
  }

  const neverDone = candidates.find((c) => c.last === null);
  if (neverDone) {
    return { menu: neverDone.menu, reason: `${neverDone.menu.group}はまだ記録がありません` };
  }

  const oldest = candidates.reduce((best, cur) => (cur.last! < best.last! ? cur : best));
  const days = Math.round((Date.parse(date) - Date.parse(oldest.last!)) / 86_400_000);
  if (days <= 0) {
    return { menu: STRETCH_MENU, reason: "今日はもう全身を鍛えました。ストレッチで整えましょう" };
  }
  return {
    menu: oldest.menu,
    reason: `${oldest.menu.group}は ${days} 日空いています`,
  };
};
