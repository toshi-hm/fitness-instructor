import { useCallback, useEffect, useId, useRef, useState } from "react";

import type { Exercise, Workout } from "../shared/schema.ts";
import { formatDate, useAction, useHistory } from "./api.ts";
import { type GuideItem, isStretch, selectCooldown } from "./cooldown.ts";
import { distanceOf, retitle, usesDistance, withDistance } from "./distance.ts";
import { DistanceSlider } from "./DistanceSlider.tsx";
import { ErrorText } from "./ErrorText.tsx";
import { ExercisePicker } from "./ExercisePicker.tsx";
import {
  describe,
  EFFORTS,
  formatDuration,
  holdSeconds,
  lastTime,
  newBests,
  sessionKey,
  toActual,
} from "./exercises.ts";
import { findHowTo } from "./howto.ts";
import { ExerciseName, MovingFigure } from "./HowTo.tsx";
import { clearSessionProgress } from "./leftover.ts";
import { exerciseLevel } from "./levels.ts";
import { type SessionOrder, setPrefs, usePrefs } from "./prefs.ts";
import {
  type AutoNextTarget,
  currentExerciseIndex,
  nextAutoStart,
  nextExerciseAfterSet,
} from "./sessionOrder.ts";
import {
  appendExercise,
  canRemoveExercise,
  pickedAfterAppend,
  type Progress,
  removeExercise,
} from "./sessionProgress.ts";
import { exerciseRestSeconds } from "./shorten.ts";
import { buildSwappedExercise, swapCandidates } from "./swapExercise.ts";
import { showToast } from "./toast.ts";
import { Accordion, CountUp, Icon, Ring, Segmented, Slider, Switch } from "./ui.tsx";
import {
  holdCue,
  nextExerciseCue,
  PREP_SECONDS,
  prepareVoice,
  REP_SECONDS,
  repPlan,
  repProgress,
  repTotalSeconds,
  setEndCue,
  speak,
  stopVoice,
} from "./voice.ts";
import { selectWarmup } from "./warmup.ts";

/** 途中でアプリが閉じられても続きから再開できるよう、端末に残す */
const load = (id: string): Progress | null => {
  try {
    return JSON.parse(localStorage.getItem(sessionKey(id)) ?? "null");
  } catch {
    return null;
  }
};

interface Hold {
  index: number;
  set: number;
  phase: "prep" | "hold";
  end: number;
  total: number;
  holdTotal: number;
  reps?: { target: number; repSeconds: number; sides: 1 | 2 };
}

const restFor = (seconds: number, auto = false) => ({
  end: Date.now() + seconds * 1000,
  total: seconds,
  auto,
});
const holdFor = (index: number, set: number, minutes: number): Hold => ({
  index,
  set,
  phase: "prep",
  end: Date.now() + PREP_SECONDS * 1000,
  total: PREP_SECONDS,
  holdTotal: holdSeconds(minutes),
});
const repsFor = (
  index: number,
  set: number,
  target: number,
  note: string | null | undefined,
  name?: string,
): Hold => {
  const { repSeconds, sides } = repPlan(note, name);
  return {
    index,
    set,
    phase: "prep",
    end: Date.now() + PREP_SECONDS * 1000,
    total: PREP_SECONDS,
    holdTotal: repTotalSeconds(target, repSeconds, sides),
    reps: { target, repSeconds, sides },
  };
};
const toHold = (target: AutoNextTarget): Hold => {
  if (target.kind === "hold") return holdFor(target.index, target.set, target.minutes);
  const found = findHowTo(target.name);
  return repsFor(
    target.index,
    target.set,
    target.reps,
    target.note,
    found?.exact ? found.howTo.name : undefined,
  );
};

let audio: AudioContext | undefined;
/** iPhone はタップの中で準備しないと、あとから音を鳴らせない */
const prepareSound = () => {
  audio ??= new AudioContext();
  void audio.resume();
};
const beep = () => {
  if (!audio) return;
  for (const delay of [0, 0.35]) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    volume.gain.value = 0.2;
    tone.frequency.value = 880;
    tone.connect(volume).connect(audio.destination);
    tone.start(audio.currentTime + delay);
    tone.stop(audio.currentTime + delay + 0.2);
  }
};

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** 準備運動や運動後のストレッチを案内する。閉じている間は図を動かさない */
const ExerciseGuide = ({ title, items }: { title: string; items: GuideItem[] }) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (items.length === 0) return null;
  return (
    <section className="panel grid gap-2">
      <button
        type="button"
        className="flex min-h-12 w-full items-center justify-between gap-4 text-left text-sm font-semibold"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <span>
          {title}（{items.length}種目）
        </span>
        <span className={`transition duration-300 ease-spring ${open ? "rotate-180" : ""}`}>
          <Icon path="M6 9l6 6 6-6" />
        </span>
      </button>
      {open && (
        <ul id={id} className="grid gap-4 pt-2">
          {items.map(({ howTo, seconds }) => (
            <li key={howTo.name} className="flex items-center gap-4">
              <div className="w-24 shrink-0">
                <MovingFigure howTo={howTo} />
              </div>
              <div className="grid min-w-0 flex-1 gap-2">
                <span className="text-sm">
                  <ExerciseName name={howTo.name} />
                </span>
                <span className="num text-xs text-sub">
                  {howTo.dose.startsWith("左右") ? `左右 ${seconds}秒` : `${seconds}秒`}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export const EffortChoice = ({ value = null }: { value?: number | null }) => (
  <Segmented
    legend="きつさ"
    name="effort"
    options={EFFORTS.map((label, i) => ({ value: String(i + 1), label }))}
    defaultValue={String(value ?? 2)}
  />
);

/** 記録の前に、終えたことが伝わる印 */
const Celebration = () => (
  <svg viewBox="0 0 120 120" className="mx-auto size-32 fill-none" aria-hidden="true">
    {Array.from({ length: 12 }, (_, i) => (
      <line
        key={i}
        x1="60"
        y1="18"
        x2="60"
        y2="4"
        pathLength="1"
        strokeDasharray="1"
        strokeWidth="4"
        strokeLinecap="round"
        className="animate-burst stroke-accent [animation-delay:350ms]"
        transform={`rotate(${i * 30} 60 60)`}
      />
    ))}
    <circle cx="60" cy="60" r="36" className="origin-center animate-pop fill-accent" />
    <path
      d="M44 61l11 11 21-23"
      pathLength="1"
      strokeDasharray="1"
      strokeWidth="7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="animate-draw stroke-on-accent"
    />
  </svg>
);

const Stepper = ({
  label,
  value,
  step,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number | null;
  step: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number | null) => void;
}) => {
  const set = (next: number) => onChange(next < min ? null : Math.min(max, next));
  return (
    <div className="grid gap-2">
      <span className="text-xs text-sub">{label}</span>
      <div className="flex items-center rounded-full border border-line bg-panel/70">
        <button
          type="button"
          className="size-12 shrink-0 text-xl disabled:opacity-40"
          aria-label={`${label}を減らす`}
          disabled={disabled}
          onClick={() => set((value ?? 0) - step)}
        >
          −
        </button>
        <input
          className="num w-full min-w-0 bg-transparent text-center text-xl font-bold disabled:opacity-40"
          type="number"
          inputMode={step % 1 === 0 ? "numeric" : "decimal"}
          aria-label={label}
          value={value ?? ""}
          disabled={disabled}
          onChange={(e) => set(e.target.value === "" ? min - 1 : Number(e.target.value))}
        />
        <button
          type="button"
          className="size-12 shrink-0 text-xl disabled:opacity-40"
          aria-label={`${label}を増やす`}
          disabled={disabled}
          onClick={() => set((value ?? 0) + step)}
        >
          ＋
        </button>
      </div>
    </div>
  );
};

export const Session = ({ workout, onClose }: { workout: Workout; onClose: () => void }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const pickerRef = useRef<HTMLSelectElement>(null);
  const pickerAreaRef = useRef<HTMLDivElement>(null);
  const patch = useAction("patchWorkout");
  const { data: history = [] } = useHistory();
  const [progress, setProgress] = useState<Progress>(
    () =>
      load(workout.id) ?? {
        startedAt: Date.now(),
        exercises: workout.exercises,
        done: workout.exercises.map(() => 0),
      },
  );
  const [now, setNow] = useState(() => Date.now());
  const [rest, setRest] = useState<{ end: number; total: number; auto?: boolean } | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const { restSeconds, sound, voice, autoNext, order } = usePrefs();
  const [picked, setPicked] = useState<number | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [swapped, setSwapped] = useState<{ index: number; before: Exercise } | null>(null);
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const noticeIdRef = useRef(0);
  const progressRef = useRef(progress);
  const restSecondsRef = useRef(restSeconds);
  const autoNextRef = useRef(autoNext);
  const voiceRef = useRef(voice);
  const orderRef = useRef(order);
  const pickedRef = useRef(picked);
  const finishingRef = useRef(finishing);
  const holdRef = useRef(hold);
  const lastCueRef = useRef<number | null>(null);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);
  useEffect(() => {
    restSecondsRef.current = restSeconds;
  }, [restSeconds]);
  useEffect(() => {
    autoNextRef.current = autoNext;
  }, [autoNext]);
  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);
  useEffect(() => {
    orderRef.current = order;
  }, [order]);
  useEffect(() => {
    pickedRef.current = picked;
  }, [picked]);
  useEffect(() => {
    finishingRef.current = finishing;
  }, [finishing]);
  useEffect(() => {
    holdRef.current = hold;
  }, [hold]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const announce = (text: string) => setNotice({ id: ++noticeIdRef.current, text });

  useEffect(() => {
    dialog.current?.showModal();
    const sync = () => setNow(Date.now());
    const timer = setInterval(sync, 500);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      stopVoice();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(sessionKey(workout.id), JSON.stringify(progress));
    } catch (error) {
      console.info("途中経過を端末に残せません", error);
    }
  }, [workout.id, progress]);

  // 運動中に画面が消えないようにする。別のアプリから戻ると解除されているので取り直す
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let closed = false;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (closed) void lock.release();
      } catch (error) {
        console.info("画面の点灯を保てません", error);
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);

  const canAutoStart = () =>
    autoNextRef.current && !finishingRef.current && !dialog.current?.querySelector("dialog[open]");

  const startHold = useCallback((next: Hold, keepVoice = false) => {
    if (holdRef.current) return;
    holdRef.current = next;
    prepareSound();
    if (voiceRef.current) prepareVoice();
    if (!keepVoice) stopVoice();
    setNow(next.end - next.total * 1000);
    setRest(null);
    setHold(next);
  }, []);

  const sayNext = () => {
    const { exercises, done } = progressRef.current;
    const cue = voiceRef.current && nextExerciseCue(exercises, done, pickedRef.current);
    if (cue) speak(cue);
  };

  /** 休憩のあと、次のセットを自動で始める。始めなければ false */
  const startNext = useCallback(() => {
    const { exercises, done } = progressRef.current;
    const target = canAutoStart() ? nextAutoStart(exercises, done, pickedRef.current) : null;
    if (!target) return false;
    // 休憩中に終わった種目を見ていても、始める種目を開く
    setPicked(target.index);
    startHold(toHold(target), true);
    return true;
  }, [startHold]);

  const applyDone = (i: number, count: number, startRest: boolean, fromTimer = false) => {
    const p = progressRef.current;
    const next = p.done.map((n, j) => (j === i ? count : n));
    const nextPicked = nextExerciseAfterSet(p.exercises, next, i, orderRef.current, startRest);
    setProgress({ ...p, done: next });
    // 終わったら、次の種目を自動で開く
    setPicked(nextPicked);
    const remaining = p.exercises.some((e, j) => (next[j] ?? 0) < (e.sets ?? 1));
    const willRest = startRest && remaining && !isStretch(p.exercises[i]?.name ?? "");
    setRest(
      willRest
        ? restFor(exerciseRestSeconds(p.exercises[i]?.note, restSecondsRef.current), fromTimer)
        : null,
    );
    return { next, nextPicked, willRest, nextCue: nextExerciseCue(p.exercises, next, nextPicked) };
  };

  useEffect(() => {
    if (!rest) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // 自動で始めるときは、画面に戻るまで待つ
    const waiting = () =>
      rest.auto && autoNextRef.current && document.visibilityState !== "visible";
    const finishRest = () => {
      if (waiting()) return;
      if (sound) beep();
      sayNext();
      if (!rest.auto || !startNext()) setRest(null);
    };
    const schedule = () => {
      clearTimeout(timer);
      if (!waiting()) timer = setTimeout(finishRest, Math.max(0, rest.end - Date.now()));
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [rest, sound, startNext]);

  useEffect(() => {
    lastCueRef.current = null;
  }, [hold]);

  useEffect(() => {
    if (!hold || hold.phase !== "hold") return;
    if (hold.reps) {
      const state = repProgress(
        hold.end - now,
        hold.reps.target,
        hold.reps.repSeconds,
        hold.reps.sides,
        lastCueRef.current,
      );
      if (!state.cue) return;
      lastCueRef.current = state.cue.key;
      if (voice) speak(state.cue.text);
      return;
    }
    const remaining = Math.ceil((hold.end - now) / 1000);
    const cue = holdCue(remaining, hold.total, lastCueRef.current);
    if (!cue) return;
    lastCueRef.current = cue.sec;
    if (voice) speak(cue.text);
  }, [hold, now, voice]);

  useEffect(() => {
    if (!hold) return;
    if (hold.phase === "prep") {
      const timer = setTimeout(
        () => {
          const start = Date.now();
          setNow(start);
          if (voice) speak("はじめ");
          setHold({
            ...hold,
            phase: "hold",
            end: start + hold.holdTotal * 1000,
            total: hold.holdTotal,
          });
        },
        Math.max(0, hold.end - Date.now()),
      );
      return () => clearTimeout(timer);
    }
    const finish = () => {
      if (sound) beep();
      holdRef.current = null;
      setHold(null);
      const done = progressRef.current.done[hold.index] ?? 0;
      const { next, nextPicked, willRest, nextCue } = applyDone(
        hold.index,
        Math.max(done, hold.set),
        true,
        true,
      );
      if (voice) {
        const cue = setEndCue(willRest, nextCue, orderRef.current, true);
        if (cue) speak(cue);
      }
      if (!willRest && canAutoStart()) {
        const target = nextAutoStart(progressRef.current.exercises, next, nextPicked);
        if (target) startHold(toHold(target), true);
      }
    };
    const timer = setTimeout(finish, Math.max(0, hold.end - Date.now()));
    return () => clearTimeout(timer);
  }, [hold, sound, voice, startHold]);

  const update = (i: number, change: Partial<Exercise>) =>
    setProgress((p) => ({
      ...p,
      exercises: p.exercises.map((e, j) => (j === i ? { ...e, ...change } : e)),
    }));

  const replace = (i: number, exercise: Exercise) =>
    setProgress((p) => ({
      ...p,
      exercises: p.exercises.map((e, j) => (j === i ? exercise : e)),
    }));

  const swapTo = (i: number, targetName: string) => {
    const before = progress.exercises[i];
    if (!before || (progress.done[i] ?? 0) > 0 || hold !== null) return;
    const next = buildSwappedExercise(before, targetName, history);
    if (!next) return;
    replace(i, next);
    setSwapped({ index: i, before });
  };

  const remove = (i: number) => {
    const name = progressRef.current.exercises[i]?.name;
    const next = removeExercise(
      progressRef.current,
      i,
      pickedRef.current,
      swapped,
      holdRef.current,
      orderRef.current,
    );
    if (!next) return;
    progressRef.current = next.progress;
    pickedRef.current = next.picked;
    holdRef.current = next.hold;
    setProgress(next.progress);
    setPicked(next.picked);
    setSwapped(next.swapped);
    setHold(next.hold);
    const remaining = next.progress.exercises.some(
      (e, j) => (next.progress.done[j] ?? 0) < (e.sets ?? 1),
    );
    if (!remaining) setRest(null);
    if (name) announce(`${name}を外しました`);
    requestAnimationFrame(() => {
      pickerRef.current?.focus();
      pickerAreaRef.current?.scrollIntoView({ block: "nearest" });
    });
  };

  const close = () => {
    stopVoice();
    onClose();
  };

  const tick = (i: number, set: number) => {
    prepareSound();
    if (voice) prepareVoice();
    stopVoice();
    const count = progress.done[i] === set ? set - 1 : set;
    holdRef.current = null;
    setHold(null);
    const completed = count === set;
    const { willRest, nextCue } = applyDone(i, count, completed);
    if (voice && completed) {
      const cue = setEndCue(willRest, nextCue, orderRef.current, false);
      if (cue) speak(cue);
    }
  };

  const actual = toActual(progress.exercises, progress.done, progress.plannedCount);
  const dropped = progress.exercises.filter(
    (e, i) => progress.done[i] === 0 && !actual.includes(e),
  );
  // 開いておくのは 1 種目だけ。選んでいなければ、まだ終わっていない最初の種目
  const current = picked ?? currentExerciseIndex(progress.exercises, progress.done, null);
  const left = rest ? rest.end - now : 0;
  const holdLeft = hold ? hold.end - now : 0;
  const repState =
    hold?.phase === "hold" && hold.reps
      ? repProgress(holdLeft, hold.reps.target, hold.reps.repSeconds, hold.reps.sides, null)
      : null;
  const totalSets = progress.exercises.reduce((n, e) => n + (e.sets ?? 1), 0);
  const doneSets = progress.done.reduce((a, b) => a + b, 0);
  const bests = finishing ? newBests(history, actual) : [];
  const warmup = !finishing && doneSets === 0 && !hold ? selectWarmup(progress.exercises) : [];
  const cooldown = finishing ? selectCooldown(actual) : [];
  const volume = actual.reduce((n, e) => n + (e.weight_kg ?? 0) * (e.reps ?? 0) * (e.sets ?? 1), 0);

  return (
    <dialog
      ref={dialog}
      aria-label={`${workout.title}の運動モード`}
      className="m-0 h-dvh max-h-none w-screen max-w-none scroll-pb-[calc(11rem+env(safe-area-inset-bottom))] bg-page text-ink"
      onCancel={(e) => {
        // 中で開いた「やり方」を閉じただけのとき
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        close();
      }}
    >
      <div
        className={`mx-auto grid min-h-full max-w-xl gap-4 px-4 pb-4 pt-[max(16px,env(safe-area-inset-top))] ${warmup.length > 0 ? "grid-rows-[auto_auto_1fr_auto]" : "grid-rows-[auto_1fr_auto]"}`}
      >
        <header className="flex items-center gap-4">
          <div className="grid min-w-0 flex-1 gap-2">
            <h2 className="truncate text-lg font-bold">{workout.title}</h2>
            <p className="num text-sm text-sub">
              経過 {clock(now - progress.startedAt)}、{doneSets} / {totalSets}セット
            </p>
            <span className="block h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <span
                className="block h-full rounded-full bg-accent transition-[width] duration-500 ease-spring"
                style={{ width: `${(doneSets / totalSets) * 100}%` }}
              />
            </span>
          </div>
          <button type="button" className="btn" onClick={close}>
            中断する
          </button>
        </header>

        {finishing ? (
          <form
            className="grid content-start gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              patch.mutate(
                {
                  id: workout.id,
                  status: "done",
                  effort: Number(form.get("effort")),
                  note: String(form.get("note")).trim() || null,
                  exercises: actual,
                  title: retitle(workout.title, workout.exercises, actual),
                },
                {
                  onSuccess: () => {
                    const cleared = clearSessionProgress(workout.id);
                    onClose();
                    showToast(
                      cleared
                        ? "実施を記録しました"
                        : "実施を記録しました（端末の途中記録を消せませんでした）",
                    );
                  },
                },
              );
            }}
          >
            <Celebration />
            <h3 className="text-center text-2xl font-bold">おつかれさまでした</h3>
            {volume > 0 && (
              <p className="text-center text-sm text-sub">
                持ち上げた重さの合計{" "}
                <span className="num text-3xl font-bold text-ink">
                  <CountUp value={volume} />
                </span>{" "}
                kg
              </p>
            )}
            {bests.length > 0 && (
              <section className="grid gap-2 rounded-3xl bg-soft p-4 text-sm">
                <h4 className="font-bold">最高を更新しました</h4>
                <ul>
                  {bests.map((b, i) => (
                    <li key={i}>
                      {b.name} <span className="num font-bold">{b.now}</span>
                      <span className="text-sub">（これまで {b.best}）</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-sub">直近300件の運動の記録と比べています。</p>
              </section>
            )}
            <ul className="panel grid gap-2 text-sm">
              {actual.map((e, i) => (
                <li key={i}>
                  <span className="font-semibold">{e.name}</span>{" "}
                  <span className="text-sub">{describe({ ...e, note: null })}</span>
                </li>
              ))}
            </ul>
            {dropped.length > 0 && (
              <p className="text-sm text-alert">
                {doneSets === 0
                  ? "足した種目は、チェックしていないので記録に残りません: "
                  : "チェックしていない種目は記録に残りません: "}
                {dropped.map((e) => e.name).join("、")}
              </p>
            )}
            <EffortChoice />
            <label className="grid gap-2 text-xs text-sub">
              メモ（痛みや気づいたこと）
              <input
                className="field text-ink"
                name="note"
                maxLength={1000}
                defaultValue={workout.note ?? ""}
              />
            </label>
            <button className="btn-primary min-h-14 text-base" disabled={patch.isPending}>
              この内容で記録する
            </button>
            <button type="button" className="btn" onClick={() => setFinishing(false)}>
              運動に戻る
            </button>
            <ErrorText error={patch.error} />
            <ExerciseGuide title="このあとのストレッチ" items={cooldown} />
          </form>
        ) : (
          <>
            <ExerciseGuide title="始める前の準備運動" items={warmup} />
            <ol className="grid content-start gap-2">
              {progress.exercises.map((e, i) => {
                const last = lastTime(history, e.name);
                const done = progress.done[i] ?? 0;
                const sets = e.sets ?? 1;
                if (i !== current) {
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        className={`panel flex min-h-12 w-full items-center gap-4 py-2 text-left text-sm ${done >= sets ? "text-sub" : ""}`}
                        onClick={() => setPicked(i)}
                      >
                        <span className="min-w-0 flex-1 truncate font-semibold">{e.name}</span>
                        <span className="num">
                          {hold?.index === i
                            ? hold.phase === "prep"
                              ? `準備 ${Math.max(0, Math.ceil(holdLeft / 1000))}秒`
                              : repState
                                ? repState.switching
                                  ? `反対側 ${Math.max(0, Math.ceil(repState.phaseLeftMs / 1000))}秒`
                                  : `計測中 ${repState.count} / ${hold.reps!.target}回`
                                : `計測中 ${clock(holdLeft)}`
                            : done >= sets
                              ? "完了"
                              : `${done} / ${sets}セット`}
                        </span>
                      </button>
                    </li>
                  );
                }
                const found = findHowTo(e.name);
                const howTo = found?.exact ? found.howTo : null;
                const next = last?.effort === 1 ? exerciseLevel(e.name).next : undefined;
                const swap =
                  done === 0 && hold === null ? swapCandidates(e.name, progress.exercises) : null;
                const original = swap && swapped?.index === i ? swapped.before : null;
                const swaps = [
                  { label: "やさしくする", name: swap?.previous },
                  { label: "きつくする", name: swap?.next },
                ].filter((s) => s.name && s.name !== original?.name);
                const removable = canRemoveExercise(progress, i, hold?.index ?? null);
                // 入力を消して打ち直す間も、欄を残す
                const planned = workout.exercises[i];
                const distance =
                  usesDistance(e) || (planned?.name === e.name && usesDistance(planned));
                // 自重の種目は回数だけでよい。重りを付けた記録があれば重量も出す
                const weighted =
                  (!distance && (!howTo || howTo.gear)) ||
                  e.weight_kg ||
                  (workout.exercises[i]?.name === e.name && workout.exercises[i]?.weight_kg) ||
                  last?.exercise.weight_kg;
                return (
                  <li key={i} className="panel grid animate-appear gap-4">
                    <div className="flex items-center gap-4">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-lg font-bold">
                          <ExerciseName name={e.name} />
                          {done >= sets && (
                            <span className="inline-block animate-pop pl-2 text-sm text-accent">
                              完了
                            </span>
                          )}
                        </h3>
                        <p className="text-sm text-sub">
                          {[
                            e.minutes && formatDuration(e.minutes),
                            e.note,
                            last &&
                              `前回 ${formatDate(last.date)} ${describe({ ...last.exercise, note: null })}`,
                          ]
                            .filter(Boolean)
                            .join("、")}
                        </p>
                      </div>
                      {howTo && (
                        <div className="w-32 shrink-0">
                          <MovingFigure howTo={howTo} />
                        </div>
                      )}
                    </div>
                    {next && (
                      <p className="text-sm text-sub">前回は楽でした。次は{next}も試せます</p>
                    )}
                    {distance && (
                      <div className="grid gap-2">
                        <Stepper
                          label="距離 km"
                          value={distanceOf(e.note)}
                          step={0.5}
                          min={0.1}
                          max={500}
                          onChange={(km) => update(i, { note: withDistance(e.note, km) })}
                        />
                        <DistanceSlider
                          value={distanceOf(e.note)}
                          onChange={(km) => update(i, { note: withDistance(e.note, km) })}
                        />
                      </div>
                    )}
                    {e.minutes ? (
                      hold?.index === i ? (
                        <div className="flex animate-pop items-center gap-4">
                          <div className="w-28">
                            <Ring ratio={holdLeft / (hold.total * 1000)}>
                              <span className="text-xs text-sub">
                                {hold.phase === "prep"
                                  ? "準備"
                                  : e.sets
                                    ? `${hold.set}セット目`
                                    : "残り"}
                              </span>
                              <p role="timer" className="num text-2xl leading-tight font-bold">
                                {hold.phase === "prep"
                                  ? `${Math.max(0, Math.ceil(holdLeft / 1000))}秒`
                                  : clock(holdLeft)}
                              </p>
                            </Ring>
                          </div>
                          <button
                            type="button"
                            className="btn flex-1"
                            onClick={() => {
                              stopVoice();
                              setHold(null);
                            }}
                          >
                            やめる
                          </button>
                        </div>
                      ) : (
                        done < sets && (
                          <button
                            type="button"
                            className="btn-primary"
                            disabled={hold !== null}
                            onClick={() => startHold(holdFor(i, done + 1, e.minutes!))}
                          >
                            {e.sets
                              ? `${done + 1}セット目を計る（${formatDuration(e.minutes)}）`
                              : `計る（${formatDuration(e.minutes)}）`}
                          </button>
                        )
                      )
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-4">
                          {weighted && (
                            <Stepper
                              label="重量 kg"
                              value={e.weight_kg ?? null}
                              step={2.5}
                              min={0.1}
                              max={500}
                              onChange={(weight_kg) => update(i, { weight_kg })}
                            />
                          )}
                          {(!distance || e.reps) && (
                            <Stepper
                              label="回数"
                              value={e.reps ?? null}
                              step={1}
                              min={1}
                              max={1000}
                              disabled={hold?.index === i}
                              onChange={(reps) => update(i, { reps: reps && Math.round(reps) })}
                            />
                          )}
                        </div>
                        {hold?.index === i ? (
                          <div className="flex animate-pop items-center gap-4">
                            <div className="w-28">
                              <Ring
                                ratio={
                                  hold.phase === "prep"
                                    ? holdLeft / (hold.total * 1000)
                                    : repState
                                      ? repState.phaseLeftMs / repState.phaseTotalMs
                                      : 0
                                }
                              >
                                <span className="text-xs text-sub">
                                  {hold.phase === "prep"
                                    ? "準備"
                                    : repState?.switching
                                      ? "反対側"
                                      : hold.reps?.sides === 2
                                        ? repState?.side === 1
                                          ? "片側"
                                          : "反対側"
                                        : (hold.reps?.repSeconds ?? 0) > REP_SECONDS
                                          ? "左右で1回"
                                          : e.sets
                                            ? `${hold.set}セット目`
                                            : "回数"}
                                </span>
                                <p role="timer" className="num text-2xl leading-tight font-bold">
                                  {hold.phase === "prep"
                                    ? `${Math.max(0, Math.ceil(holdLeft / 1000))}秒`
                                    : repState?.switching
                                      ? `${Math.max(0, Math.ceil(repState.phaseLeftMs / 1000))}秒`
                                      : `${repState?.count ?? 0} / ${hold.reps?.target ?? e.reps}`}
                                </p>
                              </Ring>
                            </div>
                            <button
                              type="button"
                              className="btn flex-1"
                              onClick={() => {
                                stopVoice();
                                setHold(null);
                              }}
                            >
                              やめる
                            </button>
                          </div>
                        ) : (
                          e.reps &&
                          done < sets && (
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={hold !== null}
                              onClick={() =>
                                startHold(repsFor(i, done + 1, e.reps!, e.note, howTo?.name))
                              }
                            >
                              {e.sets ? `${done + 1}セット目を数える` : "数える"}
                            </button>
                          )
                        )}
                      </>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {Array.from({ length: sets }, (_, k) => k + 1).map((set) => (
                        <button
                          key={set}
                          type="button"
                          aria-pressed={set <= done}
                          aria-label={`${e.name} ${set}セット目`}
                          // 別の種目を計っている間に押すと、その計測が消えてしまう
                          disabled={hold !== null && hold.index !== i}
                          className={`num min-h-12 min-w-12 rounded-full border-2 px-2 font-bold transition duration-300 ease-spring active:scale-90 disabled:opacity-40 ${set <= done ? "scale-105 border-accent bg-accent text-on-accent" : "border-line"}`}
                          onClick={() => tick(i, set)}
                        >
                          {e.sets ? set : "できた"}
                        </button>
                      ))}
                    </div>
                    {(original || swaps.length > 0 || removable) && (
                      <div className="flex flex-wrap gap-2">
                        {original && (
                          <button
                            type="button"
                            className="btn text-xs"
                            onClick={() => {
                              replace(i, original);
                              setSwapped(null);
                            }}
                          >
                            元に戻す（{original.name}）
                          </button>
                        )}
                        {swaps.map(({ label, name }) => (
                          <button
                            key={label}
                            type="button"
                            className="btn text-xs text-sub"
                            onClick={() => swapTo(i, name!)}
                          >
                            {label}（{name}）
                          </button>
                        ))}
                        {removable && (
                          <button
                            type="button"
                            className="btn text-xs text-sub"
                            onClick={() => remove(i)}
                          >
                            外す
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <div ref={pickerAreaRef}>
              {progress.exercises.length < 30 && (
                <ExercisePicker
                  selectRef={pickerRef}
                  history={history}
                  onSelect={(name) => {
                    const before = progressRef.current;
                    const next = appendExercise(before, name, history);
                    if (next === before) return;
                    const nextPicked = pickedAfterAppend(
                      before,
                      pickedRef.current,
                      holdRef.current !== null,
                    );
                    pickedRef.current = nextPicked;
                    setPicked(nextPicked);
                    progressRef.current = next;
                    setProgress(next);
                    announce(`${name}を足しました`);
                    requestAnimationFrame(() =>
                      pickerAreaRef.current?.scrollIntoView({ block: "nearest" }),
                    );
                  }}
                />
              )}
              <div role="status" aria-atomic="true">
                {notice && (
                  <p key={notice.id} className="mt-2 text-sm text-accent">
                    {notice.text}
                  </p>
                )}
              </div>
            </div>
            <footer className="glass-float sticky bottom-[max(16px,env(safe-area-inset-bottom))] rounded-4xl p-4">
              {rest ? (
                <div className="flex animate-pop items-center gap-4">
                  <div className="w-24">
                    <Ring ratio={left / (rest.total * 1000)}>
                      <span className="text-xs text-sub">休憩</span>
                      <p role="timer" className="num text-xl leading-tight font-bold">
                        {clock(left)}
                      </p>
                    </Ring>
                  </div>
                  <div className="grid flex-1 grid-cols-2 gap-2">
                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        setRest({ ...rest, end: rest.end + 30_000, total: rest.total + 30 })
                      }
                    >
                      ＋30秒
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        stopVoice();
                        if (rest.auto && startNext()) sayNext();
                        else setRest(null);
                      }}
                    >
                      とばす
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-2">
                  <Accordion title={`休憩 ${restSeconds}秒`}>
                    <Slider
                      label="休憩の長さ"
                      text={`${restSeconds}秒`}
                      value={restSeconds}
                      min={15}
                      max={300}
                      step={15}
                      onChange={(value) => setPrefs({ restSeconds: value })}
                    />
                    {progress.exercises.length > 1 && (
                      <Segmented
                        legend="進め方"
                        name="order"
                        options={[
                          { value: "straight", label: "同じ種目を続ける" },
                          { value: "circuit", label: "1セットずつ順番に" },
                        ]}
                        defaultValue={order}
                        onChange={(value) => setPrefs({ order: value as SessionOrder })}
                      />
                    )}
                    <Switch
                      label="タイマーの終わりに音を鳴らす"
                      checked={sound}
                      onChange={(value) => setPrefs({ sound: value })}
                    />
                    <Switch
                      label="声で知らせる"
                      checked={voice}
                      onChange={(value) => {
                        if (value) prepareVoice();
                        else stopVoice();
                        setPrefs({ voice: value });
                      }}
                    />
                    <Switch
                      label="次のセットを自動で始める"
                      checked={autoNext}
                      onChange={(value) => setPrefs({ autoNext: value })}
                    />
                  </Accordion>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      stopVoice();
                      setHold(null);
                      setRest(null);
                      setFinishing(true);
                    }}
                  >
                    運動を終える
                  </button>
                </div>
              )}
            </footer>
          </>
        )}
      </div>
    </dialog>
  );
};
