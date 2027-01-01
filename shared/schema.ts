import { z } from "zod";

import { BODY_FIELDS, type BodyKey } from "./body.ts";
import { EVENT_COLORS } from "./colors.ts";

const date = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM");
const minutes = z.number().int().min(1).max(600);
const kcal = z.number().int().min(0).max(5000);
const protein = z.number().min(0).max(500);
const note = z.string().trim().max(1000);

const exerciseSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  sets: z.number().int().min(1).max(50).nullish(),
  reps: z.number().int().min(1).max(1000).nullish(),
  weight_kg: z.number().min(0).max(500).nullish(),
  minutes: z.number().min(0).max(600).nullish(),
  note: z.string().trim().max(200).nullish(),
});

const exercises = z.array(exerciseSchema).max(30);
const title = z.string().trim().min(1).max(100);

const workoutInputSchema = z.strictObject({
  title,
  start_time: time.nullish(),
  minutes,
  kcal: kcal.nullish(),
  exercises: exercises.default([]),
  reason: note.nullish(),
});

export const planSchema = z.strictObject({
  days: z
    .array(z.strictObject({ date, workouts: z.array(workoutInputSchema).max(10) }))
    .max(31)
    .refine((days) => new Set(days.map((d) => d.date)).size === days.length, "duplicate date")
    .default([]),
  meals: z
    .array(z.strictObject({ recipe_id: z.uuid(), kcal, protein_g: protein.nullish() }))
    .max(300)
    .default([]),
});

export const myMenuSchema = z.strictObject({ title, minutes, kcal: kcal.nullable(), exercises });
export type MyMenuPatch = z.infer<typeof myMenuPatchSchema>;
export type MyMenuInput = z.infer<typeof myMenuSchema>;
export type MyMenu = MyMenuInput & { id: string };

export const newWorkoutSchema = workoutInputSchema.extend({
  date,
  /** done は、もう終えた運動をそのまま記録する */
  status: z.enum(["planned", "done"]).default("planned"),
});

/** 色・通知・場所は Google 側だけに保存する。省略すると今の設定のまま */
export const scheduleSchema = z.strictObject({
  date,
  start_time: time,
  minutes,
  color: z.enum(EVENT_COLORS).optional(),
  reminder_minutes: z.number().int().min(0).max(40_320).nullable().optional(),
  location: z.string().trim().max(200).optional(),
});

const notEmpty = [
  (v: object) => Object.keys(v).length > 0,
  "at least one field is required",
] as const;

export const workoutPatchSchema = z
  .strictObject({
    status: z.enum(["planned", "done", "skipped"]),
    effort: z.number().int().min(1).max(3).nullable(),
    note: note.nullable(),
    /** 実際に行った重量・回数・セット数。提案の内容を置き換える */
    exercises,
    /** 距離を直したとき、「ランニング3km」のような題名もそろえる */
    title,
  })
  .partial()
  .refine(...notEmpty);

/** 送った項目だけを置き換える。種目を 0 件にはできない */
export const myMenuPatchSchema = myMenuSchema
  .extend({ exercises: exercises.min(1) })
  .partial()
  .refine(...notEmpty);

/** 始める前の予定の種目を置き換える */
export const planExercisesSchema = z.strictObject({ exercises, title: title.optional() });

export const mealPatchSchema = z
  .strictObject({
    portion: z.number().min(0).max(10),
    kcal: kcal.nullable(),
    protein_g: protein.nullable(),
  })
  .partial()
  .refine(...notEmpty);

const body = Object.fromEntries(
  BODY_FIELDS.map((f) => {
    const value = z.number().min(f.min).max(f.max);
    return [f.key, (f.step === 1 ? value.int() : value).nullable()];
  }),
) as Record<BodyKey, z.ZodNullable<z.ZodNumber>>;

export const healthPatchSchema = z
  .strictObject({
    weight_kg: z.number().min(20).max(400).nullable(),
    sleep_hours: z.number().min(0).max(24).nullable(),
    steps: z.number().int().min(0).max(200_000).nullable(),
    condition: z.number().int().min(1).max(5).nullable(),
    note: note.nullable(),
    ...body,
  })
  .partial()
  .refine(...notEmpty);

export const profileSchema = z.strictObject({ profile: z.string().trim().max(4000) });

/** null は目標なし */
export const goalsSchema = z.strictObject({
  intake_kcal: z.number().int().min(500).max(10_000).nullable(),
  protein_g: z.number().int().min(1).max(500).nullable(),
  steps: z.number().int().min(100).max(100_000).nullable(),
  weekly_minutes: z.number().int().min(1).max(5000).nullable(),
  weight_kg: z.number().min(20).max(400).nullable(),
});

export const loginSchema = z.strictObject({
  email: z.string().trim().min(1).max(320),
  password: z.string().min(1).max(200),
  code: z
    .string()
    .regex(/^\d{6}$/, "6 桁の数字")
    .optional(),
});

export const rangeSchema = z.object({ from: date, to: date }).refine(({ from, to }) => {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  return days >= 0 && days < 31;
}, "range must be 1 to 31 days");

export type Goals = z.infer<typeof goalsSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type Exercise = z.infer<typeof exerciseSchema>;
export type NewWorkout = z.input<typeof newWorkoutSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
export type WorkoutPatch = z.infer<typeof workoutPatchSchema>;
export type PlanExercises = z.infer<typeof planExercisesSchema>;
export type MealPatch = z.infer<typeof mealPatchSchema>;
export type HealthPatch = z.infer<typeof healthPatchSchema>;

export interface Workout {
  id: string;
  date: string;
  title: string;
  start_time: string | null;
  minutes: number;
  kcal: number | null;
  exercises: Exercise[];
  reason: string | null;
  status: "proposed" | "planned" | "done" | "skipped";
  effort: number | null;
  note: string | null;
  on_calendar: boolean;
}

export interface Meal {
  recipe_id: string;
  slot: "breakfast" | "lunch" | "dinner";
  name: string;
  /** レシピ全体が何人前か */
  servings: number | null;
  ingredients: { name: string; quantity: number | null; unit: string | null }[];
  cooked: boolean;
  /** 本人が食べた量（人前） */
  portion: number;
  /** 1 人前の推定値 */
  kcal: number | null;
  protein_g: number | null;
}

export interface Health extends Record<BodyKey, number | null> {
  weight_kg: number | null;
  sleep_hours: number | null;
  condition: number | null;
  note: string | null;
  /** その日の合計。iPhone のヘルスケアから届くか、手で入れる */
  steps: number | null;
  /** 運動の分も含むので、burned_kcal には足さない */
  active_kcal: number | null;
}

export interface Day {
  date: string;
  meals: Meal[];
  workouts: Workout[];
  health: Health | null;
  intake_kcal: number;
  intake_protein_g: number;
  /** 食べたのに kcal が未推定で、intake_kcal に入っていない食事の数 */
  unestimated_meals: number;
  burned_kcal: number;
}

export interface DaysResponse {
  profile: string;
  goals: Goals;
  housekeeper: "ok" | "error" | "unconfigured";
  days: Day[];
}

export interface CalendarResponse {
  status: "ok" | "error" | "disconnected" | "unconfigured";
  /** Google 側の変更を運動の予定に取り込んだ */
  changed: boolean;
  events: { title: string; start: string | null; end: string | null }[];
}
