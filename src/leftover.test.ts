import { expect, test } from "bun:test";

import type { Day, Workout } from "../shared/schema.ts";
import { canEditPlan, sessionKey } from "./exercises.ts";
import { clearSessionProgress, hasSessionProgress, pickLeftover, shortDate } from "./leftover.ts";

const workout = (overrides: Partial<Workout> = {}): Workout => ({
  id: "w1",
  date: "2026-04-10",
  title: "下半身",
  start_time: null,
  minutes: 20,
  kcal: 120,
  exercises: [{ name: "スクワット", sets: 3, reps: 10 }],
  reason: null,
  status: "planned",
  effort: null,
  note: null,
  on_calendar: false,
  ...overrides,
});

const day = (date: string, workouts: Workout[]): Day => ({
  date,
  meals: [],
  workouts,
  health: null,
  intake_kcal: 0,
  intake_protein_g: 0,
  unestimated_meals: 0,
  burned_kcal: 0,
});

const TODAY = "2026-04-11";

test("残っている予定が無いときは null", () => {
  expect(pickLeftover([], TODAY)).toBeNull();
  expect(pickLeftover([day("2026-04-10", [])], TODAY)).toBeNull();
});

test("複数日に残っているときは、いちばん新しい日の予定を選ぶ", () => {
  const older = workout({ id: "old", date: "2026-04-06", title: "上半身" });
  const newer = workout({ id: "new", date: "2026-04-10", title: "下半身" });
  expect(pickLeftover([day("2026-04-06", [older]), day("2026-04-10", [newer])], TODAY)?.id).toBe(
    "new",
  );
});

test("7日前は対象、8日前は対象外", () => {
  const sevenDaysAgo = workout({ id: "d7", date: "2026-04-04" });
  const eightDaysAgo = workout({ id: "d8", date: "2026-04-03" });
  expect(pickLeftover([day("2026-04-03", [eightDaysAgo])], TODAY)).toBeNull();
  expect(
    pickLeftover([day("2026-04-03", [eightDaysAgo]), day("2026-04-04", [sevenDaysAgo])], TODAY)?.id,
  ).toBe("d7");
});

test("今日と未来の予定は対象外", () => {
  const todayPlan = workout({ id: "today", date: TODAY });
  const tomorrowPlan = workout({ id: "future", date: "2026-04-12" });
  expect(
    pickLeftover([day(TODAY, [todayPlan]), day("2026-04-12", [tomorrowPlan])], TODAY),
  ).toBeNull();
});

test("done・skipped・proposed は対象外", () => {
  const d = day("2026-04-10", [
    workout({ id: "done", status: "done" }),
    workout({ id: "skipped", status: "skipped" }),
    workout({ id: "proposed", status: "proposed" }),
  ]);
  expect(pickLeftover([d], TODAY)).toBeNull();
});

test("on_calendar が true の予定は対象外", () => {
  const onCal = workout({ id: "cal", date: "2026-04-10", on_calendar: true });
  const offCal = workout({ id: "off", date: "2026-04-09", on_calendar: false });
  expect(pickLeftover([day("2026-04-10", [onCal])], TODAY)).toBeNull();
  expect(pickLeftover([day("2026-04-09", [offCal]), day("2026-04-10", [onCal])], TODAY)?.id).toBe(
    "off",
  );
});

test("同じ日に複数あるときは、後ろの（新しい）予定を選ぶ", () => {
  const first = workout({ id: "first", date: "2026-04-10", title: "上半身" });
  const second = workout({ id: "second", date: "2026-04-10", title: "下半身" });
  expect(pickLeftover([day("2026-04-10", [first, second])], TODAY)?.id).toBe("second");
});

test("運動モードの途中経過がある予定は対象外", () => {
  const inProgress = workout({ id: "wip", date: "2026-04-10" });
  const other = workout({ id: "other", date: "2026-04-09" });
  const hasProgress = (id: string) => id === "wip";
  expect(pickLeftover([day("2026-04-10", [inProgress])], TODAY, hasProgress)).toBeNull();
  expect(
    pickLeftover([day("2026-04-09", [other]), day("2026-04-10", [inProgress])], TODAY, hasProgress)
      ?.id,
  ).toBe("other");
});

test("shortDate はゼロ埋めなしの M/D を返す", () => {
  expect(shortDate("2026-04-05")).toBe("4/5");
  expect(shortDate("2026-12-23")).toBe("12/23");
});

test("予定の種目を直す: 表示したあとに別のタブで途中の記録ができたら、読み直して直せなくする", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const items = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key: string) => items.get(key) ?? null },
  });
  try {
    const w = workout();
    expect(canEditPlan(w, hasSessionProgress(w.id))).toBe(true);
    items.set(sessionKey(w.id), "{}");
    expect(canEditPlan(w, hasSessionProgress(w.id))).toBe(false);
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("途中の記録: 消去できなければ失敗を返し、正常な記録は指示した運動だけ消す", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const items = new Map([
    [sessionKey("w1"), "saved"],
    [sessionKey("w2"), "other"],
  ]);
  let deny = true;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => items.get(key) ?? null,
      removeItem: (key: string) => {
        if (deny) throw new DOMException("denied", "SecurityError");
        items.delete(key);
      },
    },
  });
  try {
    expect(clearSessionProgress("w1")).toBe(false);
    expect(hasSessionProgress("w1")).toBe(true);
    deny = false;
    expect(clearSessionProgress("w1")).toBe(true);
    expect(hasSessionProgress("w1")).toBe(false);
    expect(hasSessionProgress("w2")).toBe(true);
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
