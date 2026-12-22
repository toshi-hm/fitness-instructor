import { z } from "zod";

import type { DaysResponse, Meal } from "../shared/schema.ts";
import type { Env } from "./env.ts";

const recipeSchema = z.object({
  id: z.string(),
  name: z.string(),
  servings: z.number().nullable(),
  ingredients: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().nullable(),
      unit: z.string().nullable(),
    }),
  ),
  cooked_at: z.string().nullable(),
});
const menusSchema = z.object({
  days: z.array(
    z.object({
      date: z.string(),
      meals: z.object({
        breakfast: z.array(recipeSchema),
        lunch: z.array(recipeSchema),
        dinner: z.array(recipeSchema),
      }),
    }),
  ),
});

type MenuMeal = Omit<Meal, "portion" | "kcal" | "protein_g"> & { date: string };

/** housekeeper の menu-api から献立を読む。落ちていても運動側は使えるよう、例外にしない。 */
export const fetchMenus = async (
  env: Env,
  from: string,
  to: string,
): Promise<{ status: DaysResponse["housekeeper"]; meals: MenuMeal[] }> => {
  if (!env.HOUSEKEEPER_API_URL || !env.HOUSEKEEPER_TOKEN) {
    return { status: "unconfigured", meals: [] };
  }
  try {
    const res = await fetch(`${env.HOUSEKEEPER_API_URL}/menus?from=${from}&to=${to}`, {
      headers: { Authorization: `Bearer ${env.HOUSEKEEPER_TOKEN}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { days } = menusSchema.parse(await res.json());
    return {
      status: "ok",
      meals: days.flatMap(({ date, meals }) =>
        (["breakfast", "lunch", "dinner"] as const).flatMap((slot) =>
          meals[slot].map((r) => ({
            date,
            slot,
            recipe_id: r.id,
            name: r.name,
            servings: r.servings,
            ingredients: r.ingredients,
            cooked: r.cooked_at !== null,
          })),
        ),
      ),
    };
  } catch (error) {
    console.error("[housekeeper]", error);
    return { status: "error", meals: [] };
  }
};
