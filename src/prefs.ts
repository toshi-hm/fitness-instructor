import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

/** 運動モードでの進め方。同じ種目を続けるか、1セットずつ順番に回すか */
export type SessionOrder = "straight" | "circuit";

/** この端末だけの表示設定 */
interface Prefs {
  theme: "auto" | "light" | "dark";
  motion: boolean;
  glass: number;
  sound: boolean;
  voice: boolean;
  autoNext: boolean;
  restSeconds: number;
  order: SessionOrder;
}

const KEY = "prefs";
const DEFAULTS: Prefs = {
  theme: "auto",
  motion: true,
  glass: 60,
  sound: true,
  voice: false,
  autoNext: false,
  restSeconds: 90,
  order: "straight",
};

const load = (): Prefs => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
};

let prefs = load();
const listeners = new Set<() => void>();
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

export const motionOn = () => prefs.motion && !reduced.matches;

const apply = () => {
  const root = document.documentElement;
  root.dataset.theme = prefs.theme;
  root.style.setProperty("--glass", String(prefs.glass));
  root.dataset.motion = motionOn() ? "on" : "off";
};
apply();
reduced.addEventListener("change", () => {
  apply();
  for (const listener of listeners) listener();
});

export const setPrefs = (change: Partial<Prefs>) => {
  prefs = { ...prefs, ...change };
  apply();
  for (const listener of listeners) listener();
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch (error) {
    console.info("表示設定を保存できません", error);
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const usePrefs = () => useSyncExternalStore(subscribe, () => prefs);
/** 表示中に設定が変わったら、すぐ従う必要がある動きに使う */
export const useMotionOn = () => useSyncExternalStore(subscribe, motionOn);

/** 画面の切り替えを、進む向きのある動きでつなぐ。対応していない端末ではすぐ切り替わる */
export const navigate = (update: () => void, direction: "forward" | "back" = "forward") => {
  if (!("startViewTransition" in document) || !motionOn()) {
    update();
    return;
  }
  document.documentElement.dataset.nav = direction;
  document.startViewTransition(() => flushSync(update));
};
