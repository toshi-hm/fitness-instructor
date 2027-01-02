import type { Exercise, NewWorkout, Workout } from "../shared/schema.ts";
import { addDays, weekOf } from "./api.ts";
import { findHowTo } from "./howto.ts";
import { BODYWEIGHT_MENUS } from "./menus.ts";
import { muscleBalance } from "./muscleBalance.ts";
import { progressMenu } from "./progressMenu.ts";

/** 空いている部位から順に、4 メニューをくり返す。 */
export const assignWeek = (dates: string[], history: Workout[] = []) => {
  const sorted = [...new Set(dates)].sort();
  const first = sorted[0];
  if (!first) return [];
  const last = new Map(muscleBalance([], history, first, first).map((b) => [b.group, b.last]));
  const menus = BODYWEIGHT_MENUS.filter((m) => m.group !== undefined).sort((a, b) =>
    (last.get(a.group!) ?? "").localeCompare(last.get(b.group!) ?? ""),
  );
  let previous: string[] = [];
  return sorted.map((date, i) => {
    const consecutive = Date.parse(date) - Date.parse(sorted[i - 1] ?? "") === 86_400_000;
    const groupsOf = (menu: (typeof menus)[number]) =>
      menu.exercises.map((e) => findHowTo(e.name)?.howTo.group).filter((g) => g !== undefined);
    const index = consecutive
      ? menus.findIndex((menu) => !groupsOf(menu).some((group) => previous.includes(group)))
      : 0;
    const menu = menus.splice(index, 1)[0]!;
    menus.push(menu);
    previous = groupsOf(menu);
    return { date, menu: progressMenu(menu, history, date) };
  });
};

export interface Planned {
  date: string;
  menu: Pick<Workout, "title" | "minutes" | "exercises">;
}

const namesOf = ({ exercises }: Pick<Workout, "exercises">) =>
  exercises
    .map((e) => e.name)
    .sort()
    .join("\n");

type Copy = Planned & { key: string };
type Target = Pick<Workout, "date" | "status" | "title" | "exercises">;

const matchedCopies = (items: readonly Copy[], workouts: readonly Target[]) => {
  // 同じ運動を1日に2回した日もあるので、今週の1件は先週の1件とだけ対にする。題名が同じものを先に見る
  const left = workouts.filter((w) => w.status !== "skipped");
  const taken = new Set<string>();
  for (const same of [
    (w: (typeof left)[number], menu: Planned["menu"]) => w.title === menu.title,
    (w: (typeof left)[number], menu: Planned["menu"]) =>
      w.exercises.length > 0 && namesOf(w) === namesOf(menu),
  ]) {
    for (const { key, date, menu } of items) {
      if (taken.has(key)) continue;
      const index = left.findIndex((w) => w.date === date && same(w, menu));
      if (index < 0) continue;
      left.splice(index, 1);
      taken.add(key);
    }
  }
  return taken;
};

// JSON のキー順と、空の任意項目の null / undefined の違いを除いて送信内容を比べる。
const exerciseValues = (e: Exercise) =>
  [e.name, e.sets, e.reps, e.weight_kg, e.minutes, e.note].map((v) => v ?? null);

const sameCopy = (w: Target & { minutes: number }, p: Copy) =>
  w.date === p.date &&
  w.status !== "skipped" &&
  w.title === p.menu.title &&
  w.minutes === p.menu.minutes &&
  JSON.stringify(w.exercises.map(exerciseValues)) ===
    JSON.stringify(p.menu.exercises.map(exerciseValues));

/** 応答が失われた可能性のある送信だけを、新しい予定の同じ内容と1対1で照合する。 */
export const pendingCopies = <T extends Copy>(
  plan: T[],
  workouts: (Target & { id: string; minutes: number })[],
  before: ReadonlySet<string>,
  saved: readonly { key: string; id: string }[],
  attempted: ReadonlySet<string>,
) => {
  const known = new Set(saved.map((s) => s.id));
  const confirmed = new Set(saved.map((s) => s.key));
  const newRows = workouts.filter((w) => !before.has(w.id) && !known.has(w.id));
  return plan.filter((p) => {
    if (confirmed.has(p.key)) return false;
    if (!attempted.has(p.key)) return true;
    const match = newRows.findIndex((w) => sameCopy(w, p));
    if (match < 0) return true;
    newRows.splice(match, 1);
    return false;
  });
};

/**
 * 元の週（月曜から）に実施した運動を、入れる週の同じ曜日に置く。history は新しい順。
 * きつさ・メモ・消費 kcal・開始時刻は、その日の結果なので引き継がない。
 */
export const lastWeek = (
  history: Workout[],
  workouts: Pick<Workout, "date" | "status" | "title" | "exercises">[],
  today: string,
  from = addDays(today, -7),
  to = today,
) => {
  const source = weekOf(from);
  const target = weekOf(to);
  const items = history
    .filter((w) => w.status === "done" && source.includes(w.date))
    .toReversed()
    .map(({ id, date, title, minutes, exercises }) => ({
      key: id,
      date: target[source.indexOf(date)]!,
      menu: { title, minutes, exercises },
    }));
  const taken = matchedCopies(items, workouts);
  return items.map((item) => ({
    ...item,
    blocked:
      item.date < today ? "過ぎた曜日です" : taken.has(item.key) ? "すでに入っています" : null,
  }));
};

export const pendingWeek = <T extends { date: string }>(
  plan: T[],
  workouts: Pick<Workout, "date" | "status">[],
) => plan.filter((p) => !workouts.some((w) => w.date === p.date && w.status !== "skipped"));

/** 保存できた日をその都度知らせ、失敗したら残りは送らない。 */
export const saveWeek = async <T extends Planned>(
  plan: T[],
  add: (workout: NewWorkout) => Promise<{ id: string }>,
  saved: (entry: { date: string; id: string }, item: T) => void,
  reload: () => Promise<unknown>,
  attempting?: (item: T) => void,
) => {
  try {
    for (const item of plan) {
      const { date, menu } = item;
      attempting?.(item);
      const { id } = await add({
        date,
        title: menu.title,
        minutes: menu.minutes,
        exercises: menu.exercises,
        status: "planned",
      });
      saved({ date, id }, item);
    }
  } catch (error) {
    await reload();
    throw error;
  }
};
