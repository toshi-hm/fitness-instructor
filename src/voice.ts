import type { Exercise } from "../shared/schema.ts";

export const PREP_SECONDS = 5;

export interface HoldCue {
  sec: number;
  text: string;
}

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
  const index =
    picked !== null && (done[picked] ?? 0) < (exercises[picked]?.sets ?? 1)
      ? picked
      : exercises.findIndex((e, i) => (done[i] ?? 0) < (e.sets ?? 1));
  if (index < 0) return null;
  const exercise = exercises[index];
  if (!exercise) return null;
  const doneCount = done[index] ?? 0;
  if (doneCount > 0) return `次は${exercise.name}、${doneCount + 1}セット目`;
  return `次は${exercise.name}`;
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
