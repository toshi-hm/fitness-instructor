import { expect, test } from "bun:test";

import { formatDate } from "./api.ts";

test("formatDate: 今年の日付は月日と曜日だけにし、違う年は年も出す", () => {
  expect(formatDate("2026-12-31", "2026-12-31")).toBe("12/31(木)");
  expect(formatDate("2026-01-01", "2026-12-31")).toBe("1/1(木)");
  expect(formatDate("2027-01-01", "2026-12-31")).toBe("2027/1/1(金)");
  expect(formatDate("2026-12-31", "2027-01-01")).toBe("2026/12/31(木)");
  expect(formatDate("2027-01-01", "2027-01-01")).toBe("1/1(金)");
});
