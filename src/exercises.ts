import type { Exercise, Schedule, Workout } from "../shared/schema.ts";

export const EFFORTS = ["楽だった", "ちょうどよい", "きつかった"];

/** 分（小数も可）をいちばん近い秒に丸める */
export const holdSeconds = (minutes: number) => Math.max(1, Math.round(minutes * 60));

/** 分を「30秒」「1分30秒」「5分」のように表す */
export const formatDuration = (minutes: number) => {
  const total = holdSeconds(minutes);
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m === 0) return `${s}秒`;
  if (s === 0) return `${m}分`;
  return `${m}分${s}秒`;
};

export const describe = (e: Exercise) =>
  [
    e.weight_kg && `${e.weight_kg}kg`,
    e.reps && `${e.reps}回`,
    e.sets && `${e.sets}セット`,
    e.minutes && formatDuration(e.minutes),
    e.note,
  ]
    .filter(Boolean)
    .join(" ");

/** 同じ種目を最後に行ったときの内容。history は新しい順 */
export const lastTime = (history: Workout[], name: string) => {
  const workout = history.find((w) => w.exercises.some((e) => e.name === name));
  const exercise = workout?.exercises.find((e) => e.name === name);
  return workout && exercise ? { date: workout.date, exercise, effort: workout.effort } : null;
};

/** 記録の最高を超えた種目。はじめて行った種目は比べられないので含めない */
export const newBests = (history: Workout[], actual: Exercise[]) => {
  const past = history.flatMap((w) => w.exercises);
  return [...new Set(actual.map((e) => e.name))].flatMap((name) => {
    const now = actual.filter((e) => e.name === name);
    const key = (["weight_kg", "reps", "minutes"] as const).find((k) => now.some((e) => e[k]));
    if (!key) return [];
    const top = (exercises: Exercise[]) =>
      Math.max(
        0,
        ...exercises
          // 回数や時間は、重りを付けた記録とは比べない
          .filter((e) => e.name === name && (key === "weight_kg" || !e.weight_kg))
          .map((e) => e[key] ?? 0),
      );
    const [best, value] = [top(past), top(now)];
    if (best === 0 || value <= best) return [];
    const text = (v: number) => describe({ name, [key]: v });
    return [{ name, now: text(value), best: text(best) }];
  });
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

/** 始める前の予定だけ種目を直せる。途中の記録（saved）があると、そちらが優先されて直した内容が使われない */
export const canEditPlan = (w: Workout, saved: boolean) => w.status === "planned" && !saved;

/** カレンダーの説明文を種目にそろえるために送る、今と同じ日時。色・通知・場所は送らず、今の設定のままにする */
export const calendarSync = ({
  id,
  date,
  start_time,
  minutes,
  on_calendar,
}: Workout): (Schedule & { id: string }) | null =>
  on_calendar && start_time ? { id, date, start_time, minutes } : null;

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
