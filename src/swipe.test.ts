import { expect, mock, test } from "bun:test";

// prefs.ts は読み込み時に画面へ触れる
mock.module("./prefs.ts", () => ({ motionOn: () => false }));
const { isSwipe } = await import("./swipe.ts");

test("スワイプ: 大きく動かすか素早く払ったときだけ切り替える", () => {
  expect(isSwipe(-64, 2000)).toBe(true);
  expect(isSwipe(30, 50)).toBe(true);
  expect(isSwipe(-30, 400)).toBe(false);
  expect(isSwipe(12, 10)).toBe(false);
});
