import { afterEach, expect, mock, spyOn, test } from "bun:test";

import { BODY_FIELDS } from "../shared/body.ts";
import type { Day, Health, Workout } from "../shared/schema.ts";
import { csv, exportCsv, exportRanges, prepareCsv, saveCsv } from "./exportCsv.ts";

afterEach(() => mock.restore());

test("CSV は BOM・CRLF・引用符を使い、文字だけ式の先頭を無効にする", () => {
  expect(
    csv([
      ["日本語", 'a,"b"\nc', null, undefined, "", -2, 0],
      ["=1", "+1", "-1", "@a", "\ta", "\ra", " a", "a=1"],
    ]),
  ).toBe('\uFEFF日本語,"a,""b""\nc",,,,-2,0\r\n\'=1,\'+1,\'-1,\'@a,\'\ta,"\'\ra", a,a=1\r\n');
});

test("期間を31日ずつ重複・欠落なく分け、閏年と不正な期間を扱う", () => {
  expect(exportRanges("2024-01-31", "2024-04-02")).toEqual([
    { from: "2024-01-31", to: "2024-03-01" },
    { from: "2024-03-02", to: "2024-04-01" },
    { from: "2024-04-02", to: "2024-04-02" },
  ]);
  expect(exportRanges("2024-02-29", "2024-02-29")).toHaveLength(1);
  expect(() => exportRanges("2023-02-29", "2023-03-01")).toThrow();
  expect(() => exportRanges("2024-03-01", "2024-02-29")).toThrow();
});

const workout: Workout = {
  id: "one",
  date: "2024-01-01",
  title: "筋トレ",
  start_time: null,
  minutes: 20,
  kcal: null,
  exercises: [
    { name: "スクワット", reps: 10 },
    { name: "プランク", minutes: 1 },
  ],
  reason: null,
  status: "done",
  effort: 2,
  note: "=メモ",
  on_calendar: false,
};
const day: Day = {
  date: "2024-01-01",
  meals: [],
  workouts: [workout, { ...workout, id: "two", exercises: [] }, { ...workout, status: "planned" }],
  health: null,
  intake_kcal: 0,
  intake_protein_g: 0,
  unestimated_meals: 0,
  burned_kcal: 0,
};

test("実施した運動だけ1種目1行にし、種目なしの運動も残す", () => {
  const files = exportCsv([day], day.date, day.date);
  expect(files[0]?.text.split("\r\n")).toHaveLength(5);
  expect(files[0]?.text).toContain("'=メモ,スクワット,,10");
  expect(files[0]?.text).toContain("2024-01-01,two,筋トレ");
  expect(files[1]?.text.split("\r\n")).toHaveLength(2);
});

test("体調は1日1行で体組成と空欄を残す", () => {
  const health: Health = {
    ...(Object.fromEntries(BODY_FIELDS.map((f) => [f.key, null])) as Record<
      (typeof BODY_FIELDS)[number]["key"],
      null
    >),
    weight_kg: 60,
    sleep_hours: null,
    steps: 0,
    active_kcal: 100,
    condition: 3,
    note: "@体調",
    muscle_kg: 40,
  };
  const text = exportCsv([{ ...day, health }], day.date, day.date)[1]?.text;
  expect(text?.split("\r\n")).toHaveLength(3);
  expect(text).toContain("2024-01-01,60,,0,100,3,,,40,");
  expect(text).toContain("'@体調\r\n");
});

test("分割した期間の全日を取得してから2ファイルを返す", async () => {
  const fetcher = spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({
        days: Array.from({ length: 31 }, (_, i) => ({
          ...day,
          date: `2024-01-${String(i + 1).padStart(2, "0")}`,
        })),
      }),
    )
    .mockResolvedValueOnce(Response.json({ days: [{ ...day, date: "2024-02-01" }] }));
  const files = await prepareCsv("2024-01-01", "2024-02-01");
  expect(fetcher.mock.calls.map((args) => args[0])).toEqual([
    "/api/days?from=2024-01-01&to=2024-01-31",
    "/api/days?from=2024-02-01&to=2024-02-01",
  ]);
  expect(files).toHaveLength(2);
  expect(files[0]?.text).toContain("2024-02-01");
});

test("途中の取得失敗ではファイルを返さない", async () => {
  const fetcher = spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({
        days: Array.from({ length: 31 }, (_, i) => ({
          ...day,
          date: `2024-01-${String(i + 1).padStart(2, "0")}`,
        })),
      }),
    )
    .mockResolvedValueOnce(new Response("failed", { status: 500 }));
  await expect(prepareCsv("2024-01-01", "2024-02-01")).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("日付が欠けた応答ではファイルを返さない", async () => {
  spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ days: [] }));
  await expect(prepareCsv(day.date, day.date)).rejects.toThrow("記録がそろいませんでした");
});

test("共有できるときは2ファイルを共有し、取り消しをそのまま返す", async () => {
  const share = mock(async () => {
    throw new DOMException("cancel", "AbortError");
  });
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const media = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    value: () => ({ matches: true }),
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { canShare: ({ files }: ShareData) => files?.length === 2, share },
  });
  try {
    await expect(saveCsv(exportCsv([day], day.date, day.date))).rejects.toHaveProperty(
      "name",
      "AbortError",
    );
    expect(share).toHaveBeenCalledTimes(1);
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
    if (media) Object.defineProperty(globalThis, "matchMedia", media);
    else Reflect.deleteProperty(globalThis, "matchMedia");
  }
});

test("Mac はファイル共有に対応していても2ファイルをダウンロードする", async () => {
  const keys = ["navigator", "matchMedia", "document"] as const;
  const originals = keys.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
  const share = mock(async () => {});
  const click = mock(() => {});
  const links: { download: string; href: string; click: typeof click; remove: () => void }[] = [];
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { canShare: () => true, share },
  });
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    value: () => ({ matches: false }),
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      body: { append: () => {} },
      createElement: () => {
        const link = { download: "", href: "", click, remove: () => {} };
        links.push(link);
        return link;
      },
    },
  });
  spyOn(globalThis, "setTimeout").mockReturnValue(0 as unknown as ReturnType<typeof setTimeout>);
  try {
    const files = exportCsv([day], day.date, day.date);
    await saveCsv(files);
    expect(share).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(2);
    expect(links.map((link) => link.download)).toEqual(files.map((file) => file.name));
    links.forEach((link) => URL.revokeObjectURL(link.href));
  } finally {
    keys.forEach((key, i) => {
      const original = originals[i];
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
});

test("iPhone アプリの共有完了は成功、取り消しは AbortError にする", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "webkit");
  const postMessage = mock(async () => true);
  Object.defineProperty(globalThis, "webkit", {
    configurable: true,
    value: { messageHandlers: { exportCsv: { postMessage } } },
  });
  try {
    await saveCsv([]);
    postMessage.mockResolvedValueOnce(false);
    await expect(saveCsv([])).rejects.toHaveProperty("name", "AbortError");
    expect(postMessage).toHaveBeenCalledTimes(2);
  } finally {
    if (original) Object.defineProperty(globalThis, "webkit", original);
    else Reflect.deleteProperty(globalThis, "webkit");
  }
});
