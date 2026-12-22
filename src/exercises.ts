import type { Exercise, Workout } from "../shared/schema.ts";

export const EFFORTS = ["楽だった", "ちょうどよい", "きつかった"];

export const describe = (e: Exercise) =>
  [
    e.weight_kg && `${e.weight_kg}kg`,
    e.reps && `${e.reps}回`,
    e.sets && `${e.sets}セット`,
    e.minutes && `${e.minutes}分`,
    e.note,
  ]
    .filter(Boolean)
    .join(" ");

/** 同じ種目を最後に行ったときの内容。history は新しい順 */
export const lastTime = (history: Workout[], name: string) => {
  const workout = history.find((w) => w.exercises.some((e) => e.name === name));
  const exercise = workout?.exercises.find((e) => e.name === name);
  return workout && exercise ? { date: workout.date, exercise } : null;
};

/** チェックしたセット数を実績にする。1 つもチェックしていなければ、予定どおり行ったとみなす */
export const toActual = (exercises: Exercise[], done: number[]): Exercise[] =>
  done.every((n) => n === 0)
    ? exercises
    : exercises.flatMap((e, i) => {
        const sets = done[i] ?? 0;
        if (sets === 0) return [];
        return [e.sets ? { ...e, sets } : e];
      });

/** 運動モードの途中経過を端末に残すときのキー */
export const sessionKey = (workoutId: string) => `session:${workoutId}`;
