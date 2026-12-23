import { useEffect } from "react";

import { closeToast, showToastLater, useToast } from "./toast.ts";

/** 画面の下に出す。App に 1 つだけ置く */
export const Toaster = () => {
  const shown = useToast();
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(closeToast, shown.action ? 7000 : 3000);
    return () => clearTimeout(timer);
  }, [shown]);
  const { text, action } = shown ?? {};
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(max(16px,env(safe-area-inset-bottom))+var(--bar))] z-20 mx-auto max-w-md lg:bottom-6"
    >
      {text && (
        <div className="glass-float pointer-events-auto flex min-h-12 animate-appear items-center justify-between gap-2 rounded-full py-2 pr-2 pl-6 text-sm font-semibold">
          {text}
          {action && (
            <button
              type="button"
              className="min-h-12 shrink-0 rounded-full px-4 text-accent active:scale-95"
              onClick={() => {
                closeToast();
                action.run().then(
                  () => showToastLater("元に戻しました"),
                  () => showToastLater("元に戻せませんでした。通信を確かめてください"),
                );
              }}
            >
              {action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
