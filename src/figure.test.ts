import { expect, test } from "bun:test";

import { advanceTime, animate, isFigureTap, nextPoseIndex } from "./figure.ts";
import { HOW_TO } from "./howto.ts";

test("advanceTime: 停止中は進まず、ゆっくりは半分の速さで進む", () => {
  expect(advanceTime(1000, 200, false, false)).toBe(1200);
  expect(advanceTime(1000, 200, true, false)).toBe(1100);
  expect(advanceTime(1000, 200, false, true)).toBe(1000);
  expect(advanceTime(1000, 200, true, true)).toBe(1000);
  expect(advanceTime(1000, 0, false, false)).toBe(1000);
  expect(advanceTime(1000, -50, false, false)).toBe(1000);
});

test("nextPoseIndex: 複数姿勢は順に回り、1つだけは 0 のまま", () => {
  expect(nextPoseIndex(1, 2)).toBe(0);
  expect(nextPoseIndex(0, 2)).toBe(1);
  expect(nextPoseIndex(2, 4)).toBe(3);
  expect(nextPoseIndex(3, 4)).toBe(0);
  expect(nextPoseIndex(0, 1)).toBe(0);
});

test("isFigureTap: 軽く押したときだけ true、ドラッグやスクロールは false", () => {
  expect(isFigureTap(0, 0, 0)).toBe(true);
  expect(isFigureTap(3, 4, 1)).toBe(true);
  expect(isFigureTap(7, 0, 0)).toBe(false);
  expect(isFigureTap(0, 7, 0)).toBe(false);
  expect(isFigureTap(0, 0, 2)).toBe(false);
  expect(isFigureTap(0, 0, -5)).toBe(false);
});

test("animate: alternate の種目は左右を含めた姿勢数を返す", () => {
  const alternating = HOW_TO.find((h) => h.alternate);
  expect(alternating).toBeDefined();
  const { poses } = animate(alternating!);
  expect(poses.length).toBe(alternating!.poses.length * 2);
});
