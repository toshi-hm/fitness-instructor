import { expect, test } from "bun:test";

import { formatDate } from "./api.ts";

test("formatDate: 今日との差が180日以内は年を省き、181日以上離れた日付だけ年を出す", () => {
  const now = "2027-01-01";
  expect(formatDate("2026-12-31", now)).toBe("12/31(木)");
  expect(formatDate("2026-07-05", now)).toBe("7/5(日)");
  expect(formatDate("2026-07-04", now)).toBe("2026/7/4(土)");
  expect(formatDate("2026-01-01", now)).toBe("2026/1/1(木)");
  expect(formatDate("2027-06-30", now)).toBe("6/30(水)");
  expect(formatDate("2027-07-01", now)).toBe("2027/7/1(木)");
});
