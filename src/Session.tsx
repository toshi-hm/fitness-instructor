import { useCallback, useEffect, useId, useRef, useState } from "react";

import type { Exercise, Workout } from "../shared/schema.ts";
import { formatDate, today, useAction, useHistory, useWorkoutDays } from "./api.ts";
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
import { ICON } from "./icons.ts";
import { clearSessionProgress } from "./leftover.ts";
import { exerciseLevel } from "./levels.ts";
import { newMilestones } from "./milestones.ts";
import { type SessionOrder, setPrefs, usePrefs } from "./prefs.ts";
import {
  type AutoNextTarget,
  currentExerciseIndex,
  nextAutoStart,
  nextExerciseAfterSet,
  upcomingExerciseIndex,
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
import {
  Amount,
  CountUp,
  Icon,
  Menu,
  Modal,
  Ring,
  Segmented,
  Slider,
  Stat,
  Switch,
} from "./ui.tsx";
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
    <section className="panel grid gap-2 py-2 md:py-2">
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
          <Icon path={ICON.expand} />
        </span>
      </button>
      {open && (
        <ul id={id} className="grid gap-4 py-2">
          {items.map(({ howTo, seconds }) => (
            <li key={howTo.name} className="flex items-center gap-4">
              <div className="w-24 shrink-0">
                <MovingFigure howTo={howTo} />
              </div>
              <div className="grid min-w-0 flex-1 gap-2">
                <span className="text-sm">
                  <ExerciseName name={howTo.name} />
                </span>
                <span className="num text-note text-sub">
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
  <svg viewBox="0 0 120 120" className="mx-auto size-24 fill-none" aria-hidden="true">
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
  large = false,
  onChange,
}: {
  label: string;
  value: number | null;
  step: number;
  min: number;
  max: number;
  /** 離れて見る数字（回数）に使う */
  large?: boolean;
  onChange: (value: number | null) => void;
}) => {
  const set = (next: number) => onChange(next < min ? null : Math.min(max, next));
  return (
    <div className="grid min-w-0 flex-1">
      <span className="text-center text-note text-sub">{label}</span>
      <div className="flex items-center rounded-full border border-line bg-panel/70">
        <button
          type="button"
          className={`grid shrink-0 place-items-center ${large ? "size-16" : "size-12"}`}
          aria-label={`${label}を減らす`}
          onClick={() => set((value ?? 0) - step)}
        >
          <Icon path={ICON.minus} />
        </button>
        <input
          className={`num w-full min-w-0 bg-transparent text-center font-bold ${large ? "text-5xl" : "text-figure"}`}
          type="number"
          inputMode={step % 1 === 0 ? "numeric" : "decimal"}
          aria-label={label}
          value={value ?? ""}
          onChange={(e) => set(e.target.value === "" ? min - 1 : Number(e.target.value))}
        />
        <button
          type="button"
          className={`grid shrink-0 place-items-center ${large ? "size-16" : "size-12"}`}
          aria-label={`${label}を増やす`}
          onClick={() => set((value ?? 0) + step)}
        >
          <Icon path={ICON.add} />
        </button>
      </div>
    </div>
  );
};

/** 離れて見る残り時間と回数。unit は数字の下に添える */
const Dial = ({
  label,
  value,
  unit = "",
  ratio,
  wide = false,
}: {
  label: string;
  value: string;
  unit?: string;
  ratio: number;
  wide?: boolean;
}) => (
  <div
    className={`@container shrink-0 ${wide ? "w-[min(14rem,100%)] short:w-[min(11rem,100%)]" : "w-[min(11rem,100%)] short:w-[min(9rem,100%)]"}`}
  >
    <Ring ratio={ratio}>
      <span className="block text-body font-semibold text-sub">{label}</span>
      <p role="timer" className="num font-bold">
        {/* 1時間を超える時計は、輪に収まるよう小さくする */}
        <span
          className={`block leading-none ${value.length > 5 ? "text-[length:min(2.25rem,25cqw)]" : wide ? "text-[length:min(3.75rem,27cqw)] short:text-[length:min(3rem,28cqw)]" : "text-[length:min(3rem,28cqw)] short:text-[length:min(2.25rem,25cqw)]"}`}
        >
          {value}
        </span>
        {unit && <span className="text-body text-sub">{unit}</span>}
      </p>
    </Ring>
  </div>
);

/** いまの種目を替える・外す操作。ふだんは閉じておく */
const ChangeMenu = ({
  name,
  original,
  swaps,
  removable,
  onRestore,
  onSwap,
  onRemove,
}: {
  name: string;
  /** 替える前の種目名 */
  original: string | undefined;
  swaps: { label: string; icon: string; name: string }[];
  removable: boolean;
  onRestore: () => void;
  onSwap: (name: string) => void;
  onRemove: () => void;
}) => (
  <Menu
    label={`${name}を替える・外す`}
    icon={ICON.more}
    items={[
      ...(original
        ? [{ label: `元に戻す（${original}）`, icon: ICON.undo, onSelect: onRestore }]
        : []),
      ...swaps.map((s) => ({
        label: `${s.label}（${s.name}）`,
        icon: s.icon,
        onSelect: () => onSwap(s.name),
      })),
      ...(removable
        ? [{ label: "外す", icon: ICON.remove, danger: true, onSelect: onRemove }]
        : []),
    ]}
  />
);

/** 下に留めて、いつでも主な操作を押せるようにする */
const FOOTER =
  "glass-float sticky bottom-[max(16px,env(safe-area-inset-bottom))] grid gap-2 rounded-4xl p-4 short:p-2";

export const Session = ({ workout, onClose }: { workout: Workout; onClose: () => void }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const pickerRef = useRef<HTMLSelectElement>(null);
  const pickerAreaRef = useRef<HTMLDivElement>(null);
  const patch = useAction("patchWorkout");
  const { data: history = [] } = useHistory();
  const { data: workoutDays } = useWorkoutDays();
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
  const [configuring, setConfiguring] = useState(false);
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
  // 種目が進んだときや、計測・休憩が始まったときは、いちばん上の大きな数字を見せる
  const measuringNow = hold !== null;
  const resting = rest !== null;
  useEffect(() => {
    dialog.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [current, finishing, measuringNow, resting]);
  const left = rest ? rest.end - now : 0;
  const holdLeft = hold ? hold.end - now : 0;
  const repState =
    hold?.phase === "hold" && hold.reps
      ? repProgress(holdLeft, hold.reps.target, hold.reps.repSeconds, hold.reps.sides, null)
      : null;
  /** 計測中に見せる値。輪と、ほかの種目を開いている間の一覧で使う */
  const measure = () => {
    if (!hold) return null;
    const ratio = holdLeft / (hold.total * 1000);
    const seconds = (ms: number) => String(Math.max(0, Math.ceil(ms / 1000)));
    if (hold.phase === "prep")
      return { label: "準備", value: seconds(holdLeft), unit: "秒", ratio };
    const set = progress.exercises[hold.index]?.sets ? `${hold.set}セット目` : null;
    if (!hold.reps || !repState) return { label: set ?? "残り", value: clock(holdLeft), ratio };
    const repRatio = repState.phaseLeftMs / repState.phaseTotalMs;
    if (repState.switching)
      return {
        label: "反対側へ",
        value: seconds(repState.phaseLeftMs),
        unit: "秒",
        ratio: repRatio,
      };
    return {
      label:
        hold.reps.sides === 2
          ? repState.side === 1
            ? "片側"
            : "反対側"
          : hold.reps.repSeconds > REP_SECONDS
            ? "左右で1回"
            : (set ?? "回数"),
      value: String(repState.count),
      unit: `/ ${hold.reps.target}回`,
      ratio: repRatio,
    };
  };
  const measured = measure();
  const currentDone = current === null ? 0 : (progress.done[current] ?? 0);
  const currentSets = current === null ? 0 : (progress.exercises[current]?.sets ?? 1);
  const nextSet = currentDone < currentSets ? currentDone + 1 : null;
  const startTarget =
    nextSet && !hold ? nextAutoStart(progress.exercises, progress.done, current) : null;
  const upcoming =
    current === null
      ? null
      : upcomingExerciseIndex(progress.exercises, progress.done, current, order);
  const upcomingExercise = upcoming === null ? undefined : progress.exercises[upcoming];
  const totalSets = progress.exercises.reduce((n, e) => n + (e.sets ?? 1), 0);
  const doneSets = progress.done.reduce((a, b) => a + b, 0);
  const bests = finishing ? newBests(history, actual) : [];
  const reached = finishing && workoutDays ? newMilestones(workoutDays, workout, today()) : [];
  const warmup = !finishing && doneSets === 0 && !hold ? selectWarmup(progress.exercises) : [];
  const cooldown = finishing ? selectCooldown(actual) : [];
  const volume = actual.reduce((n, e) => n + (e.weight_kg ?? 0) * (e.reps ?? 0) * (e.sets ?? 1), 0);

  const finish = () => {
    stopVoice();
    setHold(null);
    setRest(null);
    setFinishing(true);
  };
  const stop = () => {
    stopVoice();
    setHold(null);
  };
  // いまの種目をいちばん上に置く
  const ordered = progress.exercises
    .map((e, i) => ({ e, i }))
    .toSorted((a, b) => Number(b.i === current) - Number(a.i === current));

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
        className={`@container mx-auto grid min-h-full max-w-xl grid-cols-1 gap-4 short:gap-2 px-4 pb-4 pt-[max(16px,env(safe-area-inset-top))] ${warmup.length > 0 ? "grid-rows-[auto_auto_1fr_auto]" : "grid-rows-[auto_1fr_auto]"}`}
      >
        <header className="flex items-center gap-2">
          <div className="grid min-w-0 flex-1 gap-2">
            <h2 className="truncate text-body leading-tight font-bold">{workout.title}</h2>
            <p className="flex flex-wrap gap-x-4 text-sm leading-tight">
              <Stat icon={ICON.time} label="経過">
                <span className="num font-bold">{clock(now - progress.startedAt)}</span>
              </Stat>
              <Stat icon={ICON.check} label="終えたセット">
                <Amount value={`${doneSets} / ${totalSets}`} unit="セット" />
              </Stat>
            </p>
            <span className="block h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <span
                className="block h-full rounded-full bg-accent transition-[width] duration-500 ease-spring"
                style={{ width: `${(doneSets / totalSets) * 100}%` }}
              />
            </span>
          </div>
          {!finishing && (
            <button
              type="button"
              className="btn-icon"
              aria-label="運動モードの設定"
              onClick={() => setConfiguring(true)}
            >
              <Icon path={ICON.settings} />
            </button>
          )}
          <button type="button" className="btn-icon" aria-label="中断する" onClick={close}>
            <Icon path={ICON.close} />
          </button>
        </header>

        {finishing ? (
          <form
            className="flex flex-col gap-4"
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
            <h3 className="text-center text-figure">おつかれさまでした</h3>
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
                <p className="text-note text-sub">直近300件の運動の記録と比べています。</p>
              </section>
            )}
            {reached.length > 0 && (
              <p className="rounded-3xl bg-soft p-4 text-center text-sm font-bold">
                節目に届きました: {reached.map((m) => m.label).join("・")}
              </p>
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
            <label className="grid gap-2 text-note text-sub">
              メモ（痛みや気づいたこと）
              <input
                className="field text-ink"
                name="note"
                maxLength={1000}
                defaultValue={workout.note ?? ""}
              />
            </label>
            <ExerciseGuide title="このあとのストレッチ" items={cooldown} />
            <footer className={`${FOOTER} mt-auto`}>
              <ErrorText error={patch.error} />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="運動に戻る"
                  onClick={() => setFinishing(false)}
                >
                  <Icon path={ICON.left} />
                </button>
                <button
                  className="btn-primary with-icon min-h-14 flex-1 text-base"
                  disabled={patch.isPending}
                >
                  <Icon path={ICON.check} />
                  この内容で記録する
                </button>
              </div>
            </footer>
          </form>
        ) : (
          <>
            <ExerciseGuide title="始める前の準備運動" items={warmup} />
            <ol className="grid grid-cols-1 content-start gap-2">
              {ordered.map(({ e, i }) => {
                const done = progress.done[i] ?? 0;
                const sets = e.sets ?? 1;
                if (i !== current) {
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        className={`panel flex min-h-12 w-full items-center gap-4 py-2 text-left text-sm md:py-2 ${done >= sets ? "text-sub" : ""}`}
                        onClick={() => setPicked(i)}
                      >
                        <span className="min-w-0 flex-1 truncate font-semibold">{e.name}</span>
                        {measured && hold?.index === i ? (
                          <Stat icon={ICON.time} label="計測中">
                            {measured.label}{" "}
                            <Amount value={measured.value} unit={measured.unit ?? ""} />
                          </Stat>
                        ) : done >= sets ? (
                          <span className="text-accent">
                            <Icon path={ICON.check} />
                            <span className="sr-only">完了</span>
                          </span>
                        ) : (
                          <Amount value={`${done} / ${sets}`} unit="セット" />
                        )}
                      </button>
                    </li>
                  );
                }
                const last = lastTime(history, e.name);
                const measuring = hold?.index === i;
                const found = findHowTo(e.name);
                const howTo = found?.exact ? found.howTo : null;
                const next = last?.effort === 1 ? exerciseLevel(e.name).next : undefined;
                const swap =
                  done === 0 && hold === null ? swapCandidates(e.name, progress.exercises) : null;
                const original = swap && swapped?.index === i ? swapped.before : null;
                const swaps = [
                  { label: "やさしくする", icon: ICON.down, name: swap?.previous },
                  { label: "きつくする", icon: ICON.up, name: swap?.next },
                ].flatMap(({ name, ...s }) =>
                  name && name !== original?.name ? [{ ...s, name }] : [],
                );
                const removable = canRemoveExercise(progress, i, hold?.index ?? null);
                const changeable = Boolean(original) || swaps.length > 0 || removable;
                // 入力を消して打ち直す間も、欄を残す
                const planned = workout.exercises[i];
                const distance =
                  usesDistance(e) || (planned?.name === e.name && usesDistance(planned));
                // 距離は下の欄で見せる
                const note = distance ? withDistance(e.note, null) : e.note;
                // 自重の種目は回数だけでよい。重りを付けた記録があれば重量も出す
                const weighted =
                  !e.minutes &&
                  ((!distance && (!howTo || howTo.gear)) ||
                    e.weight_kg ||
                    (planned?.name === e.name && planned?.weight_kg) ||
                    last?.exercise.weight_kg);
                return (
                  <li key={i} className="panel grid animate-appear grid-cols-1 gap-4">
                    <div className="flex items-center gap-4">
                      <div className="grid min-w-0 flex-1 gap-2">
                        <h3 className="text-figure">
                          <ExerciseName name={e.name} />
                        </h3>
                        {(e.sets || rest) && (
                          <p className="flex flex-wrap items-baseline gap-x-2">
                            {e.sets && (
                              <span className="text-xl">
                                <Amount
                                  value={`${Math.min(done + 1, sets)} / ${sets}`}
                                  unit="セット目"
                                />
                              </span>
                            )}
                            {rest && (
                              <span className="text-note font-semibold text-accent">
                                休憩のあと
                              </span>
                            )}
                          </p>
                        )}
                        {note && <p className="text-sm">{note}</p>}
                        {last && (
                          <p className="text-note text-sub">
                            前回 {formatDate(last.date)}{" "}
                            {describe({ ...last.exercise, note: null })}
                          </p>
                        )}
                      </div>
                      {howTo && (
                        <div className="w-32 shrink-0 short:w-24">
                          <MovingFigure howTo={howTo} />
                        </div>
                      )}
                    </div>
                    {measuring && measured ? (
                      <div className="grid animate-pop justify-items-center">
                        <Dial {...measured} wide />
                      </div>
                    ) : (
                      rest && (
                        <div className="flex animate-pop items-center justify-center gap-4 narrow:flex-wrap">
                          <Dial
                            label="休憩"
                            value={clock(left)}
                            ratio={left / (rest.total * 1000)}
                          />
                          <div className="grid flex-1 gap-2">
                            <button
                              type="button"
                              className="btn min-h-14 px-2"
                              onClick={() =>
                                setRest({ ...rest, end: rest.end + 30_000, total: rest.total + 30 })
                              }
                            >
                              ＋30秒
                            </button>
                            <button
                              type="button"
                              className="btn with-icon min-h-14 px-2"
                              onClick={() => {
                                stopVoice();
                                if (rest.auto && startNext()) sayNext();
                                else setRest(null);
                              }}
                            >
                              <Icon small path={ICON.skip} />
                              とばす
                            </button>
                          </div>
                        </div>
                      )
                    )}
                    {next && !measuring && !rest && (
                      <p className="text-note text-sub">前回は楽でした。次は{next}も試せます</p>
                    )}
                    {((!measuring && (e.minutes || !distance || e.reps)) || changeable) && (
                      <div className="flex items-end gap-2">
                        {e.minutes ? (
                          <p
                            className={`num flex-1 text-center leading-tight font-bold ${rest ? "text-figure" : "text-5xl"}`}
                          >
                            {formatDuration(e.minutes)}
                          </p>
                        ) : (
                          !measuring &&
                          (!distance || e.reps) && (
                            <Stepper
                              label="回数"
                              value={e.reps ?? null}
                              step={1}
                              min={1}
                              max={1000}
                              large={!rest}
                              onChange={(reps) => update(i, { reps: reps && Math.round(reps) })}
                            />
                          )
                        )}
                        {changeable && (
                          <div className={`ml-auto ${e.minutes || rest ? "" : "pb-2"}`}>
                            <ChangeMenu
                              name={e.name}
                              original={original?.name}
                              swaps={swaps}
                              removable={removable}
                              onRestore={() => {
                                if (original) replace(i, original);
                                setSwapped(null);
                              }}
                              onSwap={(name) => swapTo(i, name)}
                              onRemove={() => remove(i)}
                            />
                          </div>
                        )}
                      </div>
                    )}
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
                    {distance && (
                      <div className="grid">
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
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(3rem,1fr))] gap-2">
                      {Array.from({ length: sets }, (_, k) => k + 1).map((set) => (
                        <button
                          key={set}
                          type="button"
                          aria-pressed={set <= done}
                          aria-label={`${e.name} ${set}セット目`}
                          // 別の種目を計っている間に押すと、その計測が消えてしまう
                          disabled={hold !== null && !measuring}
                          className={`num with-icon min-h-14 rounded-full border-2 font-bold transition duration-300 ease-spring active:scale-90 disabled:opacity-40 ${set <= done ? "border-accent bg-accent text-on-accent" : set === done + 1 ? "border-accent" : "border-line"}`}
                          onClick={() => tick(i, set)}
                        >
                          {set <= done ? <Icon path={ICON.check} /> : e.sets ? set : "できた"}
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ol>
            <div ref={pickerAreaRef}>
              <div className="flex gap-2 narrow:flex-wrap">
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
                {nextSet && (
                  <button type="button" className="btn with-icon shrink-0 grow" onClick={finish}>
                    <Icon small path={ICON.goal} />
                    運動を終える
                  </button>
                )}
              </div>
              <div role="status" aria-atomic="true">
                {notice && (
                  <p key={notice.id} className="mt-2 text-sm text-accent">
                    {notice.text}
                  </p>
                )}
              </div>
            </div>
            <footer className={FOOTER}>
              {current !== null && (
                <p className="flex min-w-0 items-center gap-2 text-sm leading-tight short:px-2 short:pt-2">
                  <span className="shrink-0 text-note leading-tight text-sub">
                    {upcomingExercise ? "次の種目" : "最後の種目です"}
                  </span>
                  <span className="truncate font-bold">{upcomingExercise?.name}</span>
                </p>
              )}
              {hold ? (
                <button type="button" className="btn with-icon min-h-14 text-base" onClick={stop}>
                  <Icon path={ICON.stop} />
                  やめる
                </button>
              ) : current !== null && nextSet ? (
                <button
                  type="button"
                  className="btn-primary with-icon min-h-14 text-base"
                  onClick={() => {
                    if (startTarget) startHold(toHold(startTarget));
                    else tick(current, nextSet);
                  }}
                >
                  <Icon path={startTarget ? ICON.play : ICON.check} />
                  {progress.exercises[current]?.sets ? `${nextSet}セット目` : ""}
                  {startTarget
                    ? `${progress.exercises[current]?.sets ? "を" : ""}${startTarget.kind === "hold" ? "計る" : "数える"}`
                    : `${progress.exercises[current]?.sets ? "が" : ""}できた`}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary with-icon min-h-14 text-base"
                  onClick={finish}
                >
                  <Icon path={ICON.goal} />
                  運動を終える
                </button>
              )}
            </footer>
          </>
        )}
      </div>
      <Modal title="運動モードの設定" open={configuring} onClose={() => setConfiguring(false)}>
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
        <div className="grid">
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
        </div>
      </Modal>
    </dialog>
  );
};
