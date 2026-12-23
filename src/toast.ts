import { useSyncExternalStore } from "react";

interface Toast {
  text: string;
  action?: { label: string; run: () => Promise<unknown> } | undefined;
}

let toast: Toast | null = null;
const listeners = new Set<() => void>();
const waiting: Toast[] = [];
const setToast = (next: Toast | null) => {
  toast = next;
  for (const listener of listeners) listener();
};
export const closeToast = () => setToast(waiting.shift() ?? null);
export const getToast = () => toast;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** 操作の結果を短く知らせる。action には、その操作の取り消しを渡す */
export const showToast = (text: string, action?: Toast["action"]) => setToast({ text, action });

/** 取り消しの結果など、あとから届く知らせ。表示中のものの「取り消す」を奪わないよう、消えるのを待つ */
export const showToastLater = (text: string) => {
  if (toast) waiting.push({ text });
  else setToast({ text });
};

export const useToast = () => useSyncExternalStore(subscribe, getToast);
