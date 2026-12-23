import { type FormEvent, type PointerEvent, useRef } from "react";
import { flushSync } from "react-dom";

import { motionOn } from "./prefs.ts";

/** 指の動きを取り合うもの。いちばん内側の相手だけが反応する */
const OWNERS = "[data-swipe], dialog, input, select, textarea";

/** 64px 以上動かしたか、短くても素早く払ったら切り替える */
export const isSwipe = (distance: number, ms: number) =>
  Math.abs(distance) >= 64 || (Math.abs(distance) >= 24 && Math.abs(distance) / ms >= 0.5);

/** 指でのドラッグ。縦横のうち axis の向きに動き出したときだけ始まる。done は切り替えるかどうか */
export const useDrag = (
  axis: "x" | "y",
  onMove: (e: PointerEvent<HTMLElement>, distance: number) => void,
  onEnd: (e: PointerEvent<HTMLElement>, distance: number, done: boolean) => void,
) => {
  const start = useRef<{ x: number; y: number; time: number; active: boolean } | null>(null);
  const measure = (e: PointerEvent, from: { x: number; y: number }) => {
    const [x, y] = [e.clientX - from.x, e.clientY - from.y];
    return axis === "x" ? { along: x, across: y } : { along: y, across: x };
  };
  const end = (e: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const from = start.current;
    if (!from || !e.isPrimary) return;
    start.current = null;
    if (!from.active) return;
    const { along } = measure(e, from);
    onEnd(e, along, !cancelled && isSwipe(along, e.timeStamp - from.time));
  };
  return {
    "data-swipe": axis,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      // マウスでは文字の選択を優先する
      if (e.pointerType === "mouse" || !e.isPrimary) return;
      if ((e.target as Element).closest(OWNERS) !== e.currentTarget) return;
      start.current = { x: e.clientX, y: e.clientY, time: e.timeStamp, active: false };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const from = start.current;
      if (!from || !e.isPrimary) return;
      const { along, across } = measure(e, from);
      if (!from.active) {
        if (Math.max(Math.abs(along), Math.abs(across)) < 10) return;
        if (Math.abs(along) <= Math.abs(across)) {
          start.current = null;
          return;
        }
        from.active = true;
      }
      onMove(e, along);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, true),
  };
};

/** 保存していない入力があれば、そのフォームを見せて true を返す */
export const showUnsaved = () => {
  const form = document.querySelector("[data-unsaved]");
  // 閉じたシートの中なら、直前にある Tile のボタンで開く
  const tile = form?.closest("dialog:not([open])")?.previousElementSibling;
  if (tile instanceof HTMLElement) tile.click();
  form?.scrollIntoView({ block: "center" });
  return form !== null;
};

/** 左右のスワイプで前後へ切り替える。行き先がない向きは、少しだけ動いて戻る */
export const useSwipe = (previous?: () => void, next?: () => void) => {
  const leaving = useRef(false);
  return useDrag(
    "x",
    ({ currentTarget: el }, x) => {
      if (leaving.current) return;
      el.style.transform = `translateX(${(x > 0 ? previous : next) ? x : x / 4}px)`;
    },
    ({ currentTarget: el }, x, done) => {
      if (leaving.current) return;
      const from = el.style.transform;
      el.style.transform = "";
      const go = done ? (x > 0 ? previous : next) : undefined;
      if (!go || showUnsaved()) {
        if (motionOn()) el.animate({ transform: [from, "none"] }, 250);
        return;
      }
      if (!motionOn()) {
        go();
        return;
      }
      const side = Math.sign(x);
      leaving.current = true;
      const out = el.animate(
        { transform: [from, `translateX(${side * el.offsetWidth}px)`], opacity: [1, 0] },
        { duration: 160, fill: "forwards" },
      );
      out.onfinish = () => {
        leaving.current = false;
        flushSync(go);
        out.cancel();
        el.animate(
          { transform: [`translateX(${side * -64}px)`, "none"], opacity: [0, 1] },
          { duration: 280, easing: "ease-out" },
        );
      };
    },
  );
};

/** 保存していない入力がある印をフォームに付ける。スワイプで画面が替わって消えるのを防ぐ */
export const markUnsaved = (e: FormEvent<HTMLFormElement>) => {
  e.currentTarget.dataset.unsaved = "";
};
