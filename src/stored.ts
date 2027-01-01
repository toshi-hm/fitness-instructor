import { useSyncExternalStore } from "react";

import type { DaysResponse } from "../shared/schema.ts";

/** stored は、前回この端末で見た内容（最新ではない）の印 */
export type StoredDays = DaysResponse & { stored?: true };

const KEY = "days";
const CLEARED = "days-cleared";
/** 公開するたびに変わる JS の URL。形が古いデータを新しい画面で読まない */
const BUILD = import.meta.url;

/** 消すたびに変わる印。他のタブとも共有する。保存領域を使えない端末では null */
export const clearedMark = () => {
  try {
    return localStorage.getItem(CLEARED);
  } catch {
    return null;
  }
};

/** mark は読み込む前の印。読み込み中にログアウトしていたら、消した内容を書き戻さない */
export const saveDays = (data: DaysResponse, mark: string | null) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ build: BUILD, data }));
    // 書いたあとに確かめるので、他のタブのログアウトと同時でも残らない
    if (mark !== clearedMark()) localStorage.removeItem(KEY);
  } catch (error) {
    console.info("前回の内容を保存できません", error);
  }
};

export const clearDays = () => {
  try {
    // 印が先。逆だと、確かめ終えた他のタブの内容が残る
    localStorage.setItem(CLEARED, crypto.randomUUID());
  } catch (error) {
    console.info("ログアウトの印を保存できません", error);
  }
  try {
    localStorage.removeItem(KEY);
  } catch (error) {
    console.info("前回の内容を消せません", error);
  }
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

const FAVORITES_KEY = "howto-favorites";

const parseFavorites = (raw: string | null): string[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((v): v is string => typeof v === "string" && v !== ""))];
  } catch {
    return [];
  }
};

const readFavorites = (): string[] | null => {
  try {
    return parseFavorites(localStorage.getItem(FAVORITES_KEY));
  } catch {
    return null;
  }
};

/** この端末で保存した「やり方」のお気に入り */
export const loadFavorites = (): string[] => readFavorites() ?? [];

let favorites = loadFavorites();
const favoriteListeners = new Set<() => void>();

const emitFavorites = () => {
  for (const listener of favoriteListeners) listener();
};

export const toggleFavorite = (name: string) => {
  const current = readFavorites() ?? favorites;
  favorites = current.includes(name) ? current.filter((item) => item !== name) : [...current, name];
  emitFavorites();
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
  } catch (error) {
    console.info("お気に入りを保存できません", error);
  }
};

export const syncFavorites = (key: string | null, newValue: string | null) => {
  if (key !== null && key !== FAVORITES_KEY) return;
  favorites = key === FAVORITES_KEY ? parseFavorites(newValue) : loadFavorites();
  emitFavorites();
};

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => syncFavorites(e.key, e.newValue));
}

const subscribeFavorites = (listener: () => void) => {
  favoriteListeners.add(listener);
  return () => favoriteListeners.delete(listener);
};

export const useFavorites = () => useSyncExternalStore(subscribeFavorites, () => favorites);

export const reloadFavorites = () => {
  favorites = loadFavorites();
  emitFavorites();
};
