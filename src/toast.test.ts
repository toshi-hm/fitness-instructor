import { expect, test } from "bun:test";

import { closeToast, getToast, showToast, showToastLater } from "./toast.ts";

test("あとから届く知らせは、表示中の取り消しボタンを消さずに待つ", () => {
  showToast("B", { label: "取り消す", run: () => Promise.resolve() });
  showToastLater("A を元に戻しました");
  expect(getToast()?.text).toBe("B");
  closeToast();
  expect(getToast()?.text).toBe("A を元に戻しました");
  closeToast();
  expect(getToast()).toBeNull();
});
