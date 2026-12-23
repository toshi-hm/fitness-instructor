import { useSyncExternalStore } from "react";

interface Toast {
  text: string;
  action?: { label: string; run: () => Promise<unknown> } | undefined;
}

let toast: Toast | null = null;
const listeners = new Set<() => void>();
export const setToast = (next: Toast | null) => {
  toast = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** 操作の結果を短く知らせる。action には、その操作の取り消しを渡す */
export const showToast = (text: string, action?: Toast["action"]) => setToast({ text, action });

export const useToast = () => useSyncExternalStore(subscribe, () => toast);
