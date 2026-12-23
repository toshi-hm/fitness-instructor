import type { Exercise } from "../shared/schema.ts";
import type { SessionOrder } from "./prefs.ts";
import { currentExerciseIndex } from "./sessionOrder.ts";

export const PREP_SECONDS = 5;
export const REP_SECONDS = 3;
export const SWITCH_SECONDS = 5;

export interface HoldCue {
  sec: number;
  text: string;
}

export interface RepCue {
  key: number;
  text: string;
}

export interface RepState {
  count: number;
  side: 1 | 2;
  switching: boolean;
  phaseLeftMs: number;
  phaseTotalMs: number;
  cue: RepCue | null;
}

/** 「左右1回ずつ」のようにセットで分ける種目を除き、1セットの中で両側を行う種目か */
export const isSplitSide = (note: string | null | undefined): boolean =>
  Boolean(note && note.includes("左右") && !note.includes("ずつ"));

/** 1回ごとに左右を入れ替える種目。片側ずつ続けず、左右で1回と数える */
export const ALTERNATING = new Set([
  "カーテシーランジ",
  "プランクショルダータップ",
  "スイマー",
  "バードドッグ",
  "デッドバグ",
  "バイシクルクランチ",
  "ロシアンツイスト",
  "ヒールタッチ",
  "立ったままニートゥエルボー",
]);

export const repPlan = (
  note: string | null | undefined,
  name?: string,
): { repSeconds: number; sides: 1 | 2 } => {
  if (!isSplitSide(note)) return { repSeconds: REP_SECONDS, sides: 1 };
  if (name && ALTERNATING.has(name)) return { repSeconds: REP_SECONDS * 2, sides: 1 };
  return { repSeconds: REP_SECONDS, sides: 2 };
};

export const repTotalSeconds = (target: number, repSeconds: number, sides: 1 | 2): number =>
  sides === 2 ? target * repSeconds * 2 + SWITCH_SECONDS : target * repSeconds;

/** 残り時間から、今の回数・側・読む合図を求める。過ぎた合図のまとめ読みを防ぐ */
export const repProgress = (
  remainingMs: number,
  target: number,
  repSeconds: number,
  sides: 1 | 2,
  lastCue: number | null,
): RepState => {
  const repMs = repSeconds * 1000;
  const sideMs = target * repMs;
  const switchMs = SWITCH_SECONDS * 1000;
  const totalMs = sides === 2 ? sideMs * 2 + switchMs : sideMs;

  if (remainingMs <= 0) {
    return {
      count: target,
      side: sides,
      switching: false,
      phaseLeftMs: 0,
      phaseTotalMs: sideMs,
      cue: null,
    };
  }

  const clamped = Math.min(totalMs, remainingMs);
  const elapsedMs = totalMs - clamped;
  const pickCue = (key: number, text: string): RepCue | null =>
    lastCue === null || key > lastCue ? { key, text } : null;

  if (sides === 1) {
    const count = Math.min(target, Math.floor(elapsedMs / repMs));
    const cue = count >= 1 && count < target ? pickCue(count, String(count)) : null;
    return { count, side: 1, switching: false, phaseLeftMs: clamped, phaseTotalMs: sideMs, cue };
  }

  if (elapsedMs < sideMs) {
    const count = Math.floor(elapsedMs / repMs);
    const cue = count >= 1 ? pickCue(count, String(count)) : null;
    return {
      count,
      side: 1,
      switching: false,
      phaseLeftMs: sideMs - elapsedMs,
      phaseTotalMs: sideMs,
      cue,
    };
  }

  if (elapsedMs < sideMs + switchMs) {
    return {
      count: target,
      side: 1,
      switching: true,
      phaseLeftMs: sideMs + switchMs - elapsedMs,
      phaseTotalMs: switchMs,
      cue: pickCue(target, "反対側"),
    };
  }

  const side2Elapsed = elapsedMs - sideMs - switchMs;
  const count = Math.min(target, Math.floor(side2Elapsed / repMs));
  const cue =
    count === 0
      ? pickCue(target + 1, "はじめ")
      : count < target
        ? pickCue(target + 1 + count, String(count))
        : null;
  return {
    count,
    side: 2,
    switching: false,
    phaseLeftMs: Math.max(0, totalMs - elapsedMs),
    phaseTotalMs: sideMs,
    cue,
  };
};

/** 残り秒数から、いま読む合図を選ぶ。同じ合図の重複や、過ぎた合図のまとめ読みを防ぐ */
export const holdCue = (
  remainingSec: number,
  totalSec: number,
  lastCue: number | null,
): HoldCue | null => {
  if (remainingSec <= 0) return null;
  if (lastCue !== null && remainingSec >= lastCue) return null;
  if (remainingSec === 10 && totalSec >= 20) return { sec: 10, text: "あと10秒" };
  if (remainingSec === 3 || remainingSec === 2 || remainingSec === 1) {
    return { sec: remainingSec, text: String(remainingSec) };
  }
  return null;
};

/** 休憩の終わりに読む、次の種目・セットの案内 */
export const nextExerciseCue = (
  exercises: Exercise[],
  done: number[],
  picked: number | null,
): string | null => {
  const index = currentExerciseIndex(exercises, done, picked);
  if (index === null) return null;
  const exercise = exercises[index];
  if (!exercise) return null;
  const doneCount = done[index] ?? 0;
  if (doneCount > 0) return `次は${exercise.name}、${doneCount + 1}セット目`;
  return `次は${exercise.name}`;
};

/** セット終了時の案内。順番に回すときは休憩に入るときも次の種目名を伝える */
export const setEndCue = (
  willRest: boolean,
  nextCue: string | null,
  order: SessionOrder,
  fromTimer: boolean,
): string | null => {
  const prefix = fromTimer ? "おわり。" : "";
  if (willRest) {
    return order === "circuit" && nextCue ? `${prefix}休憩。${nextCue}` : `${prefix}休憩`;
  }
  if (nextCue) return `${prefix}${nextCue}`;
  return fromTimer ? "おわり" : null;
};

const synth = (): SpeechSynthesis | null =>
  typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined"
    ? speechSynthesis
    : null;

let prepared = false;

/** iOS は利用者の操作の中で一度話さないと、あとから声が出ない */
export const prepareVoice = () => {
  const api = synth();
  if (!api || prepared) return;
  prepared = true;
  const u = new SpeechSynthesisUtterance("");
  u.lang = "ja-JP";
  u.volume = 0;
  api.speak(u);
};

export const stopVoice = () => {
  synth()?.cancel();
};

export const speak = (text: string) => {
  const api = synth();
  if (!api) return;
  api.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ja-JP";
  api.speak(u);
};
