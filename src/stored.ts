import type { DaysResponse } from "../shared/schema.ts";

/** stored は、前回この端末で見た内容（最新ではない）の印 */
export type StoredDays = DaysResponse & { stored?: true };

const KEY = "days";
const CLEARED = "days-cleared";
/** 公開するたびに変わる JS の URL。形が古いデータを新しい画面で読まない */
const BUILD = import.meta.url;

/** 消すたびに変わる印。他のタブとも共有する */
export const clearedMark = () => localStorage.getItem(CLEARED);

/** mark は読み込む前の印。読み込み中にログアウトしていたら、消した内容を書き戻さない */
export const saveDays = (data: DaysResponse, mark: string | null) => {
  if (mark !== clearedMark()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ build: BUILD, data }));
  } catch (error) {
    console.info("前回の内容を保存できません", error);
  }
};

export const clearDays = () => {
  localStorage.removeItem(KEY);
  localStorage.setItem(CLEARED, crypto.randomUUID());
};

/** today を含まない古い内容は使わない */
export const loadDays = (today: string): StoredDays | undefined => {
  try {
    const { build, data } = JSON.parse(localStorage.getItem(KEY) ?? "{}") as {
      build?: string;
      data?: DaysResponse;
    };
    if (build !== BUILD || !data?.days.some((d) => d.date === today)) return undefined;
    return { ...data, stored: true };
  } catch {
    return undefined;
  }
};
