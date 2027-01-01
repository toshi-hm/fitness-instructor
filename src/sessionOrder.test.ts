import { describe, expect, test } from "bun:test";

import type { Exercise } from "../shared/schema.ts";
import { BODYWEIGHT_MENUS } from "./menus.ts";
import type { SessionOrder } from "./prefs.ts";
import {
  currentExerciseIndex,
  nextAutoStart,
  nextExerciseAfterSet,
  upcomingExerciseIndex,
} from "./sessionOrder.ts";
import { nextExerciseCue } from "./voice.ts";

const ex = (name: string, sets: number): Exercise => ({
  name,
  reps: 10,
  sets,
  weight_kg: null,
  minutes: null,
  note: null,
});

describe("nextExerciseAfterSet", () => {
  test("同じ種目を続ける: 同じセット数・違うセット数で順に終える", () => {
    const same = [ex("A", 2), ex("B", 2)];
    expect(nextExerciseAfterSet(same, [1, 0], 0, "straight", true)).toBe(0);
    expect(nextExerciseAfterSet(same, [2, 0], 0, "straight", true)).toBe(1);
    expect(nextExerciseAfterSet(same, [2, 1], 1, "straight", true)).toBe(1);
    expect(nextExerciseAfterSet(same, [2, 2], 1, "straight", true)).toBeNull();

    const diff = [ex("A", 1), ex("B", 3), ex("C", 2)];
    expect(nextExerciseAfterSet(diff, [1, 0, 0], 0, "straight", true)).toBe(1);
    expect(nextExerciseAfterSet(diff, [1, 2, 0], 1, "straight", true)).toBe(1);
    expect(nextExerciseAfterSet(diff, [1, 3, 0], 1, "straight", true)).toBe(2);
    expect(nextExerciseAfterSet(diff, [1, 3, 2], 2, "straight", true)).toBeNull();
  });

  test("1セットずつ順番に: 後ろの未完了へ進み、無ければ先頭に戻る", () => {
    const same = [ex("A", 2), ex("B", 2), ex("C", 2)];
    expect(nextExerciseAfterSet(same, [1, 0, 0], 0, "circuit", true)).toBe(1);
    expect(nextExerciseAfterSet(same, [1, 1, 0], 1, "circuit", true)).toBe(2);
    expect(nextExerciseAfterSet(same, [1, 1, 1], 2, "circuit", true)).toBe(0);
    expect(nextExerciseAfterSet(same, [2, 1, 1], 0, "circuit", true)).toBe(1);
    expect(nextExerciseAfterSet(same, [2, 2, 1], 1, "circuit", true)).toBe(2);
    expect(nextExerciseAfterSet(same, [2, 2, 2], 2, "circuit", true)).toBeNull();
  });

  test("1セットずつ順番に: セット数が違っても飛ばさず進み、残り1種目ならその種目を続ける", () => {
    const diff = [ex("A", 1), ex("B", 3), ex("C", 2)];
    const done = [0, 0, 0];
    const visited: number[] = [];
    let current: number | null = 0;
    while (current !== null) {
      visited.push(current);
      done[current] = (done[current] ?? 0) + 1;
      current = nextExerciseAfterSet(diff, done, current, "circuit", true);
    }
    // A(1), B(1), C(1), B(2), C(2), B(3)
    expect(visited).toEqual([0, 1, 2, 1, 2, 1]);
    expect(done).toEqual([1, 3, 2]);
  });

  test("1セットずつ順番に: 左右を1セットずつ行う種目は、反対側を終えてから次へ回す", () => {
    const list = [{ ...ex("A", 4), note: "左右1回ずつ" }, ex("B", 2)];
    expect(nextExerciseAfterSet(list, [1, 0], 0, "circuit", true)).toBe(0);
    expect(nextExerciseAfterSet(list, [2, 0], 0, "circuit", true)).toBe(1);
    expect(nextExerciseAfterSet(list, [2, 1], 1, "circuit", true)).toBe(0);
    expect(nextExerciseAfterSet(list, [3, 1], 0, "circuit", true)).toBe(0);
  });

  test("残り1種目だけのときは、どちらの進め方でもその種目を続ける", () => {
    const list = [ex("A", 3), ex("B", 1), ex("C", 1)];
    expect(nextExerciseAfterSet(list, [1, 1, 1], 0, "straight", true)).toBe(0);
    expect(nextExerciseAfterSet(list, [1, 1, 1], 0, "circuit", true)).toBe(0);
  });

  test("取り消し（チェックを外したとき）は、どちらの進め方でもその種目を開いたままにする", () => {
    const list = [ex("A", 2), ex("B", 2)];
    expect(nextExerciseAfterSet(list, [0, 0], 0, "straight", false)).toBe(0);
    expect(nextExerciseAfterSet(list, [0, 0], 0, "circuit", false)).toBe(0);
    expect(nextExerciseAfterSet(list, [1, 0], 1, "circuit", false)).toBe(1);
  });

  test("途中で進め方を変えても、終えたセットを保ったまま次へ進める", () => {
    const list = [ex("A", 2), ex("B", 2), ex("C", 2)];
    const done = [1, 0, 0];
    // 最初は続けていたが、ここで順番にへ切り替え
    expect(nextExerciseAfterSet(list, done, 0, "circuit", true)).toBe(1);
    done[1] = 1;
    // また続けてへ戻す
    expect(nextExerciseAfterSet(list, done, 1, "straight", true)).toBe(1);
    done[1] = 2;
    expect(nextExerciseAfterSet(list, done, 1, "straight", true)).toBe(0);
  });

  test("全メニューを両方の進め方で最後まで進めたとき、画面が開く種目と声の種目が毎回一致する", () => {
    const orders: SessionOrder[] = ["straight", "circuit"];
    for (const menu of BODYWEIGHT_MENUS) {
      const exercises = menu.exercises;
      const totalSets = exercises.reduce((sum, e) => sum + (e.sets ?? 1), 0);
      for (const order of orders) {
        const done = exercises.map(() => 0);
        let picked: number | null = null;
        let steps = 0;
        while (true) {
          const opened = picked ?? currentExerciseIndex(exercises, done, null);
          if (opened === null) break;
          done[opened] = (done[opened] ?? 0) + 1;
          steps++;
          picked = nextExerciseAfterSet(exercises, done, opened, order, true);
          const nextOpened = picked ?? currentExerciseIndex(exercises, done, null);
          const cue = nextExerciseCue(exercises, done, picked);
          if (nextOpened === null) {
            expect(cue).toBeNull();
          } else {
            expect(cue).toContain(exercises[nextOpened]!.name);
          }
        }
        expect(steps).toBe(totalSets);
        expect(done).toEqual(exercises.map((e) => e.sets ?? 1));
      }
    }
  });
});

describe("nextAutoStart", () => {
  test("秒の種目は hold、回数の種目は reps を返す", () => {
    const list: Exercise[] = [
      { name: "プランク", reps: null, sets: 2, weight_kg: null, minutes: 0.5, note: null },
      { name: "腕立て伏せ", reps: 10, sets: 2, weight_kg: null, minutes: null, note: "左右" },
    ];
    expect(nextAutoStart(list, [1, 0], 0)).toEqual({
      kind: "hold",
      index: 0,
      set: 2,
      minutes: 0.5,
    });
    expect(nextAutoStart(list, [2, 0], 0)).toEqual({
      kind: "reps",
      index: 1,
      set: 1,
      reps: 10,
      note: "左右",
      name: "腕立て伏せ",
    });
  });

  test("選び直した種目・直した回数・替えた種目をそのまま使う", () => {
    const list: Exercise[] = [
      { name: "スクワット", reps: 15, sets: 3, weight_kg: null, minutes: null, note: null },
      { name: "バックランジ", reps: 12, sets: 2, weight_kg: null, minutes: null, note: "左右" },
    ];
    expect(nextAutoStart(list, [1, 0], 1)).toEqual({
      kind: "reps",
      index: 1,
      set: 1,
      reps: 12,
      note: "左右",
      name: "バックランジ",
    });
  });

  test("回数も秒も無い種目や、すべて終わったときは null を返す", () => {
    const list: Exercise[] = [
      { name: "ウォーキング", reps: null, sets: 1, weight_kg: null, minutes: null, note: null },
    ];
    expect(nextAutoStart(list, [0], 0)).toBeNull();
    expect(nextAutoStart([ex("A", 1)], [1], 0)).toBeNull();
  });
});

test("次の種目: 続けるなら残りの最初、順番に回すなら後ろの未完了。いまの種目は出さない", () => {
  const all = [ex("A", 2), ex("B", 2), ex("C", 2)];
  expect(upcomingExerciseIndex(all, [0, 0, 0], 0, "straight")).toBe(1);
  expect(upcomingExerciseIndex(all, [0, 0, 0], 1, "straight")).toBe(0);
  expect(upcomingExerciseIndex(all, [1, 1, 0], 1, "circuit")).toBe(2);
  expect(upcomingExerciseIndex(all, [1, 1, 1], 2, "circuit")).toBe(0);
  expect(upcomingExerciseIndex(all, [2, 2, 1], 2, "straight")).toBeNull();
  expect(upcomingExerciseIndex(all, [2, 2, 1], 2, "circuit")).toBeNull();
});
