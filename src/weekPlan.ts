import type { NewWorkout, Workout } from "../shared/schema.ts";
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

export const pendingWeek = (
  plan: ReturnType<typeof assignWeek>,
  workouts: Pick<Workout, "date" | "status">[],
) => plan.filter((p) => !workouts.some((w) => w.date === p.date && w.status !== "skipped"));

/** 保存できた日をその都度知らせ、失敗したら残りは送らない。 */
export const saveWeek = async (
  plan: ReturnType<typeof assignWeek>,
  add: (workout: NewWorkout) => Promise<{ id: string }>,
  saved: (entry: { date: string; id: string }) => void,
  reload: () => Promise<unknown>,
) => {
  try {
    for (const { date, menu } of plan) {
      const { id } = await add({
        date,
        title: menu.title,
        minutes: menu.minutes,
        exercises: menu.exercises,
        status: "planned",
      });
      saved({ date, id });
    }
  } catch (error) {
    await reload();
    throw error;
  }
};
