import { BODY_FIELDS } from "../shared/body.ts";
import type { Day, DaysResponse } from "../shared/schema.ts";
import { addDays } from "./api.ts";

type Cell = string | number | null | undefined;
export interface CsvFile {
  name: string;
  text: string;
}

export const csv = (rows: Cell[][]): string =>
  "\uFEFF" +
  rows
    .map((row) =>
      row
        .map((value) => {
          const text = value === null || value === undefined ? "" : String(value);
          const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
          return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
        })
        .join(","),
    )
    .join("\r\n") +
  "\r\n";

export const exportRanges = (from: string, to: string) => {
  const valid = (date: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
  if (!valid(from) || !valid(to) || from > to) {
    throw new Error("開始日と終了日を確かめてください");
  }
  const ranges: { from: string; to: string }[] = [];
  for (let start = from; start <= to;) {
    const end = Date.parse(to) - Date.parse(start) > 30 * 86_400_000 ? addDays(start, 30) : to;
    ranges.push({ from: start, to: end });
    if (end === to) break;
    start = addDays(end, 1);
  }
  return ranges;
};

export const exportCsv = (days: Day[], from: string, to: string): CsvFile[] => [
  {
    name: `運動_${from}_${to}.csv`,
    text: csv([
      [
        "日付",
        "記録ID",
        "運動",
        "開始時刻",
        "時間(分)",
        "消費(kcal)",
        "きつさ(1〜3)",
        "メモ",
        "種目",
        "セット",
        "回数",
        "重量(kg)",
        "種目の時間(分)",
        "種目のメモ",
      ],
      ...days.flatMap((day) =>
        day.workouts
          .filter((w) => w.status === "done")
          .flatMap((w) =>
            (w.exercises.length ? w.exercises : [null]).map((e) => [
              day.date,
              w.id,
              w.title,
              w.start_time,
              w.minutes,
              w.kcal,
              w.effort,
              w.note,
              e?.name,
              e?.sets,
              e?.reps,
              e?.weight_kg,
              e?.minutes,
              e?.note,
            ]),
          ),
      ),
    ]),
  },
  {
    name: `体調_${from}_${to}.csv`,
    text: csv([
      [
        "日付",
        "体重(kg)",
        "睡眠(時間)",
        "歩数",
        "活動消費(kcal)",
        "体調(1〜5)",
        ...BODY_FIELDS.map((f) => `${f.label}${f.unit ? `(${f.unit})` : ""}`),
        "メモ",
      ],
      ...days
        .filter((day) => day.health)
        .map(({ date, health: h }) => [
          date,
          h?.weight_kg,
          h?.sleep_hours,
          h?.steps,
          h?.active_kcal,
          h?.condition,
          ...BODY_FIELDS.map((f) => h?.[f.key]),
          h?.note,
        ]),
    ]),
  },
];

export const prepareCsv = async (from: string, to: string): Promise<CsvFile[]> => {
  const days: Day[] = [];
  for (const range of exportRanges(from, to)) {
    const response = await fetch(`/api/days?from=${range.from}&to=${range.to}`);
    if (!response.ok) throw new Error("記録を読み込めませんでした。もう一度お試しください");
    const data = (await response.json()) as DaysResponse;
    const expected = (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 + 1;
    if (
      data.days.length !== expected ||
      data.days.some((day, i) => day.date !== addDays(range.from, i))
    ) {
      throw new Error("記録がそろいませんでした。もう一度お試しください");
    }
    days.push(...data.days);
  }
  return exportCsv(days, from, to);
};

export const saveCsv = async (prepared: CsvFile[]): Promise<void> => {
  const native = (
    globalThis as {
      webkit?: {
        messageHandlers?: { exportCsv?: { postMessage: (files: CsvFile[]) => Promise<boolean> } };
      };
    }
  ).webkit?.messageHandlers?.exportCsv;
  if (native) {
    if (!(await native.postMessage(prepared)))
      throw new DOMException("共有を取り消しました", "AbortError");
    return;
  }
  const files = prepared.map(
    (file) => new File([file.text], file.name, { type: "text/csv;charset=utf-8" }),
  );
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files })) {
    await navigator.share({ files });
    return;
  }
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
};
