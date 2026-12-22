import { useEffect, useRef, useState } from "react";

import type { Exercise, Workout } from "../shared/schema.ts";
import { formatDate, useAction, useHistory } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { describe, EFFORTS, lastTime, sessionKey, toActual } from "./exercises.ts";

interface Progress {
  startedAt: number;
  exercises: Exercise[];
  /** 種目ごとの、終えたセット数 */
  done: number[];
}

const RESTS = [30, 60, 90, 120, 180];

/** 途中でアプリが閉じられても続きから再開できるよう、端末に残す */
const load = (id: string): Progress | null => {
  try {
    return JSON.parse(localStorage.getItem(sessionKey(id)) ?? "null");
  } catch {
    return null;
  }
};

const restFor = (seconds: number) => ({ end: Date.now() + seconds * 1000, total: seconds });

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

export const EffortChoice = () => (
  <fieldset className="grid grid-cols-3 gap-2">
    <legend className="mb-1 text-xs text-sub">きつさ</legend>
    {EFFORTS.map((label, i) => (
      <label key={label} className="choice">
        <input
          className="sr-only"
          type="radio"
          name="effort"
          value={i + 1}
          defaultChecked={i === 1}
        />
        {label}
      </label>
    ))}
  </fieldset>
);

const Stepper = ({
  label,
  value,
  step,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number | null;
  step: number;
  min: number;
  max: number;
  onChange: (value: number | null) => void;
}) => {
  const set = (next: number) => onChange(next < min ? null : Math.min(max, next));
  return (
    <div className="grid gap-1">
      <span className="text-xs text-sub">{label}</span>
      <div className="flex items-center rounded-lg border border-line">
        <button
          type="button"
          className="size-11 shrink-0 text-xl"
          aria-label={`${label}を減らす`}
          onClick={() => set((value ?? 0) - step)}
        >
          −
        </button>
        <input
          className="num w-full min-w-0 bg-transparent text-center text-xl font-bold"
          type="number"
          inputMode="decimal"
          aria-label={label}
          placeholder="—"
          value={value ?? ""}
          onChange={(e) => set(e.target.value === "" ? min - 1 : Number(e.target.value))}
        />
        <button
          type="button"
          className="size-11 shrink-0 text-xl"
          aria-label={`${label}を増やす`}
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
  const [rest, setRest] = useState<{ end: number; total: number } | null>(null);
  const [restSeconds, setRestSeconds] = useState(
    () => Number(localStorage.getItem("rest-seconds")) || 90,
  );
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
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

  useEffect(() => {
    if (!rest) return;
    const timer = setTimeout(() => {
      beep();
      setRest(null);
    }, rest.end - Date.now());
    return () => clearTimeout(timer);
  }, [rest]);

  const update = (i: number, change: Partial<Exercise>) =>
    setProgress((p) => ({
      ...p,
      exercises: p.exercises.map((e, j) => (j === i ? { ...e, ...change } : e)),
    }));

  const tick = (i: number, set: number) => {
    prepareSound();
    const count = progress.done[i] === set ? set - 1 : set;
    const next = progress.done.map((n, j) => (j === i ? count : n));
    setProgress({ ...progress, done: next });
    const remaining = progress.exercises.some((e, j) => (next[j] ?? 0) < (e.sets ?? 1));
    const resting = count === set && remaining;
    setRest(resting ? restFor(restSeconds) : null);
  };

  const actual = toActual(progress.exercises, progress.done);
  const dropped = progress.exercises.filter(
    (e, i) => progress.done[i] === 0 && !actual.includes(e),
  );
  const left = rest ? rest.end - now : 0;

  return (
    <dialog
      ref={dialog}
      aria-label={`${workout.title}の運動モード`}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-page text-ink"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="mx-auto grid min-h-full max-w-xl grid-rows-[auto_1fr_auto] gap-4 px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <header className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-bold">{workout.title}</h2>
            <p className="num text-sm text-sub">経過 {clock(now - progress.startedAt)}</p>
          </div>
          <button type="button" className="btn" onClick={onClose}>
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
                },
                {
                  onSuccess: () => {
                    localStorage.removeItem(sessionKey(workout.id));
                    onClose();
                  },
                },
              );
            }}
          >
            <h3 className="text-2xl font-bold">おつかれさまでした</h3>
            <ul className="panel grid gap-1 text-sm">
              {actual.map((e, i) => (
                <li key={i}>
                  <span className="font-semibold">{e.name}</span>{" "}
                  <span className="text-sub">{describe({ ...e, note: null })}</span>
                </li>
              ))}
            </ul>
            {dropped.length > 0 && (
              <p className="text-sm text-alert">
                チェックしていない種目は記録に残りません: {dropped.map((e) => e.name).join("、")}
              </p>
            )}
            <EffortChoice />
            <input
              className="field"
              name="note"
              aria-label="実施メモ"
              placeholder="メモ（痛みや気づいたこと）"
              maxLength={1000}
              defaultValue={workout.note ?? ""}
            />
            <button className="btn-primary min-h-14 text-base" disabled={patch.isPending}>
              この内容で記録する
            </button>
            <button type="button" className="btn" onClick={() => setFinishing(false)}>
              運動に戻る
            </button>
            <ErrorText error={patch.error} />
          </form>
        ) : (
          <>
            <ol className="grid content-start gap-3">
              {progress.exercises.map((e, i) => {
                const last = lastTime(history, e.name);
                const done = progress.done[i] ?? 0;
                const sets = e.sets ?? 1;
                return (
                  <li key={i} className="panel grid gap-3">
                    <div>
                      <h3 className="text-lg font-bold">
                        {e.name}
                        {done >= sets && <span className="ml-2 text-sm text-accent">完了</span>}
                      </h3>
                      <p className="text-sm text-sub">
                        {[
                          e.minutes && `${e.minutes}分`,
                          e.note,
                          last &&
                            `前回 ${formatDate(last.date)} ${describe({ ...last.exercise, note: null })}`,
                        ]
                          .filter(Boolean)
                          .join("、")}
                      </p>
                    </div>
                    {workout.exercises[i]?.reps && (
                      <div className="grid grid-cols-2 gap-3">
                        <Stepper
                          label="重量 kg"
                          value={e.weight_kg ?? null}
                          step={2.5}
                          min={0.1}
                          max={500}
                          onChange={(weight_kg) => update(i, { weight_kg })}
                        />
                        <Stepper
                          label="回数"
                          value={e.reps ?? null}
                          step={1}
                          min={1}
                          max={1000}
                          onChange={(reps) => update(i, { reps: reps && Math.round(reps) })}
                        />
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {Array.from({ length: sets }, (_, k) => k + 1).map((set) => (
                        <button
                          key={set}
                          type="button"
                          aria-pressed={set <= done}
                          aria-label={`${e.name} ${set}セット目`}
                          className={`num min-h-12 min-w-12 rounded-full border-2 px-3 font-bold ${set <= done ? "border-accent bg-accent text-on-accent" : "border-line"}`}
                          onClick={() => tick(i, set)}
                        >
                          {e.sets ? set : "できた"}
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ol>
            <footer className="sticky bottom-0 -mx-4 grid gap-3 border-t border-line bg-panel px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {rest ? (
                <div className="flex items-center gap-3">
                  <p className="flex-1">
                    <span className="text-xs text-sub">休憩</span>{" "}
                    <span role="timer" className="num text-3xl font-bold">
                      {clock(left)}
                    </span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line">
                      <span
                        className="block h-full rounded-full bg-accent"
                        style={{
                          width: `${Math.min(100, Math.max(0, left / (rest.total * 10)))}%`,
                        }}
                      />
                    </span>
                  </p>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setRest({ end: rest.end + 30_000, total: rest.total + 30 })}
                  >
                    ＋30秒
                  </button>
                  <button type="button" className="btn" onClick={() => setRest(null)}>
                    とばす
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-[auto_1fr] items-center gap-3">
                  <label className="flex items-center gap-2 text-sm text-sub">
                    休憩
                    <select
                      className="field w-auto text-ink"
                      value={restSeconds}
                      onChange={(e) => {
                        setRestSeconds(Number(e.target.value));
                        localStorage.setItem("rest-seconds", e.target.value);
                      }}
                    >
                      {RESTS.map((s) => (
                        <option key={s} value={s}>
                          {s}秒
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="btn-primary min-h-12"
                    onClick={() => setFinishing(true)}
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
