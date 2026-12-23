import type { Exercise } from "../shared/schema.ts";
import type { HowTo } from "./howto.ts";
import { estimateSeconds } from "./shorten.ts";

/** dose の文から少ない方の回数・秒・分・セットを読む */
export const parseDose = (dose: string): Omit<Exercise, "name"> => {
  const [amount = "", count = ""] = dose.split("×");
  const reps = amount.match(/(\d+)(?:〜\d+)?回/);
  const seconds = amount.match(/(\d+)(?:〜\d+)?秒/);
  const mins = amount.match(/(\d+)(?:〜\d+)?分/);
  const sets = count.match(/(\d+)(?:〜\d+)?(?:セット|回)/);
  return {
    ...(reps && { reps: Number(reps[1]) }),
    ...(seconds && { minutes: Number(seconds[1]) / 60 }),
    ...(!seconds && mins && { minutes: Number(mins[1]) }),
    ...(sets && { sets: Number(sets[1]) }),
    ...(dose.includes("左右") && { note: "左右" }),
  };
};

/** やり方から、今日の予定に入れる内容を作る */
export const planFromHowTo = (howTo: Pick<HowTo, "name" | "dose">) => {
  const exercise: Exercise = { name: howTo.name, ...parseDose(howTo.dose) };
  const minutes = Math.max(1, Math.ceil(estimateSeconds([exercise]) / 60));
  return { title: howTo.name, minutes, exercises: [exercise] };
};
