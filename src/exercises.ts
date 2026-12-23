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

/** ExerciseRows の入力を読む。空欄と 0 は「なし」 */
export const readExercises = (form: FormData): Exercise[] => {
  const column = (name: string) => form.getAll(name).map((v) => Number(v) || null);
  const [reps, sets, weights, minutes] = [
    column("ex_reps"),
    column("ex_sets"),
    column("ex_weight"),
    column("ex_minutes"),
  ];
  const notes = form.getAll("ex_note").map(String);
  return form.getAll("ex_name").map((name, i) => ({
    name: String(name),
    reps: reps[i],
    sets: sets[i],
    weight_kg: weights[i],
    minutes: minutes[i],
    note: notes[i] || null,
  }));
};
