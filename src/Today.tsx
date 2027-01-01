import { type ReactNode, type RefObject, useRef, useState } from "react";

import { BODY_FIELDS } from "../shared/body.ts";
import type { Day, DaysResponse, Goals, Meal, Workout } from "../shared/schema.ts";
import {
  addDays,
  formatDate,
  timeNow,
  today,
  useAction,
  useCalendar,
  useDays,
  useHistory,
  weekOf,
} from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { Progress } from "./Goals.tsx";
import { FACES, ICON } from "./icons.ts";
import { hasSessionProgress, pickLeftover } from "./leftover.ts";
import { type Menu as WorkoutMenu, recommendMenu } from "./menus.ts";
import { MuseExchange } from "./MuseExchange.tsx";
import { progressMenu } from "./progressMenu.ts";
import { markUnsaved, useEnter, useSwipe } from "./swipe.ts";
import { showToast } from "./toast.ts";
import { Accordion, Amount, Icon, Menu, Modal, Segmented, Skeleton, Stat, Tile } from "./ui.tsx";
import { WeekStrip } from "./WeekStrip.tsx";
import { AddWorkout, WorkoutRow } from "./Workouts.tsx";

const SLOT = { breakfast: "朝", lunch: "昼", dinner: "夜" } as const;
const PORTIONS = [0, 0.5, 1, 1.5, 2, 3];

const MealRow = ({ meal }: { meal: Meal }) => {
  const patch = useAction("patchMeal");
  const portions = [...new Set([...PORTIONS, meal.portion])].sort((a, b) => a - b);
  return (
    <li className="py-2">
      <div className="flex items-center gap-4">
        <span className="text-sm text-sub">{SLOT[meal.slot]}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{meal.name}</p>
          <p className="text-xs text-sub tabular-nums">
            {meal.kcal === null
              ? "kcal 未推定（Muse に聞くと入ります）"
              : `1人前 約${meal.kcal}kcal${meal.protein_g === null ? "" : `・たんぱく質 ${meal.protein_g}g`}`}
          </p>
        </div>
        <select
          className="field w-28 shrink-0"
          aria-label={`${meal.name}を食べた量`}
          value={meal.portion}
          disabled={patch.isPending}
          onChange={(e) => patch.mutate({ id: meal.recipe_id, portion: Number(e.target.value) })}
        >
          {portions.map((p) => (
            <option key={p} value={p}>
              {p === 0 ? "なし" : `${p}人前`}
            </option>
          ))}
        </select>
      </div>
      <ErrorText error={patch.error} />
    </li>
  );
};

/** 並びは DB の値。0 番目は未記録 */
const CONDITIONS = ["なし", "悪い", "低め", "ふつう", "良い", "最高"];

const HealthForm = ({ day }: { day: Day }) => {
  const save = useAction("putHealth");
  // 入力を始めたときの記録。途中でヘルスケアから届いても、フォームを作り直して入力を消さない
  const [editing, setEditing] = useState<Day | null>(null);
  const h = (editing?.date === day.date ? editing : day).health;
  return (
    <form
      key={JSON.stringify([
        ...[h?.weight_kg, h?.sleep_hours, h?.steps, h?.condition, h?.note],
        ...BODY_FIELDS.map((f) => h?.[f.key]),
      ])}
      className="grid grid-cols-3 items-end gap-4 @max-[20rem]:grid-cols-2"
      onChange={(e) => {
        markUnsaved(e);
        if (editing?.date !== day.date) setEditing(day);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const target = e.currentTarget;
        // 保存後の読み直しでフォームが作り直されても閉じられるよう、先に控える
        const dialog = target.closest("dialog");
        const form = new FormData(target);
        const num = (name: string) => {
          const value = form.get(name);
          return value ? Number(value) : null;
        };
        const weight_kg = num("weight_kg");
        const sleep_hours = num("sleep_hours");
        const steps = num("steps");
        save.mutate(
          {
            date: day.date,
            // 画面を開いたあとにヘルスケアから届いた値を、古い表示で消さない
            ...(weight_kg !== (h?.weight_kg ?? null) && { weight_kg }),
            ...(sleep_hours !== (h?.sleep_hours ?? null) && { sleep_hours }),
            ...(steps !== (h?.steps ?? null) && { steps }),
            ...Object.fromEntries(
              BODY_FIELDS.map((f) => [f.key, num(f.key)] as const).filter(
                ([key, value]) => value !== (h?.[key] ?? null),
              ),
            ),
            condition: num("condition"),
            note: String(form.get("note")).trim() || null,
          },
          {
            onSuccess: () => {
              delete target.dataset.unsaved;
              setEditing(null);
              dialog?.close();
            },
          },
        );
      }}
    >
      <label className="grid gap-2 text-xs text-sub">
        <span className="with-icon justify-start">
          <Icon small path={ICON.weight} />
          体重 kg
        </span>
        <input
          className="field text-ink"
          name="weight_kg"
          type="number"
          inputMode="decimal"
          step="0.1"
          min="20"
          max="400"
          defaultValue={h?.weight_kg ?? ""}
        />
      </label>
      <label className="grid gap-2 text-xs text-sub">
        <span className="with-icon justify-start">
          <Icon small path={ICON.sleep} />
          睡眠 時間
        </span>
        <input
          className="field text-ink"
          name="sleep_hours"
          type="number"
          inputMode="decimal"
          step="0.1"
          min="0"
          max="24"
          defaultValue={h?.sleep_hours ?? ""}
        />
      </label>
      <label className="grid gap-2 text-xs text-sub">
        <span className="with-icon justify-start">
          <Icon small path={ICON.steps} />
          歩数
        </span>
        <input
          className="field text-ink"
          name="steps"
          type="number"
          inputMode="numeric"
          min="0"
          max="200000"
          defaultValue={h?.steps ?? ""}
        />
      </label>
      <div className="col-span-full">
        <Segmented
          legend="体調"
          name="condition"
          options={CONDITIONS.map((label, i) => ({
            value: i ? String(i) : "",
            label,
            icon: FACES[i - 1],
          }))}
          defaultValue={String(h?.condition ?? "")}
        />
      </div>
      <label className="col-span-full grid gap-2 text-xs text-sub">
        メモ（痛み・疲れなど）
        <input
          className="field text-ink"
          name="note"
          maxLength={1000}
          defaultValue={h?.note ?? ""}
        />
      </label>
      <Accordion title="体重計で測った値" className="col-span-full">
        <div className="grid grid-cols-3 items-end gap-4 @max-[20rem]:grid-cols-2">
          {BODY_FIELDS.map((f) => (
            <label key={f.key} className="grid gap-2 text-xs text-sub">
              {[f.label, f.unit].filter(Boolean).join(" ")}
              <input
                className="field text-ink"
                name={f.key}
                type="number"
                inputMode={f.step === 1 ? "numeric" : "decimal"}
                min={f.min}
                max={f.max}
                step={f.step}
                defaultValue={h?.[f.key] ?? ""}
              />
            </label>
          ))}
        </div>
      </Accordion>
      <button className="btn-primary col-span-full" disabled={save.isPending}>
        体調を保存
      </button>
      <div className="col-span-full">
        <ErrorText error={save.error} />
      </div>
    </form>
  );
};

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <span className="flex w-full gap-2 text-xs">
    <span className="shrink-0 text-sub">{label}</span>
    <span className="min-w-0 truncate tabular-nums">{children}</span>
  </span>
);

const Meals = ({ day, status }: { day: Day; status: DaysResponse["housekeeper"] }) => {
  const eat = useAction("eatMeals");
  const rest = day.meals.filter((m) => m.portion === 0);
  const problem =
    status === "error"
      ? "housekeeper から献立を取得できませんでした。"
      : status === "unconfigured"
        ? "housekeeper が未接続です（README の手順 2）。"
        : day.meals.length === 0 && "この日の献立は housekeeper にありません。";
  return (
    <Tile
      title="食事"
      icon={ICON.meal}
      summary={
        problem ? (
          <span
            role={status === "error" ? "alert" : undefined}
            className={`text-note ${status === "error" ? "text-alert" : "text-sub"}`}
          >
            {problem}
          </span>
        ) : (
          (["breakfast", "lunch", "dinner"] as const).map((slot) => (
            <Line key={slot} label={SLOT[slot]}>
              {day.meals
                .filter((m) => m.slot === slot)
                .map((m) => `${m.portion > 0 ? "✓" : ""}${m.name}`)
                .join("、") || "—"}
            </Line>
          ))
        )
      }
    >
      {problem && <p className="text-body text-sub">{problem}</p>}
      {rest.length > 1 && (
        <button
          className="btn"
          disabled={eat.isPending}
          onClick={() => {
            eat.mutate(rest.map((m) => m.recipe_id));
          }}
        >
          残り{rest.length}品を、すべて1人前食べた
        </button>
      )}
      {eat.data !== undefined && eat.data.failed > 0 && (
        <p role="alert" className="text-sm text-alert">
          {eat.data.failed}品を記録できませんでした。もう一度お試しください。
        </p>
      )}
      <ul className="divide-y divide-line">
        {day.meals.map((m) => (
          <MealRow key={m.recipe_id} meal={m} />
        ))}
      </ul>
    </Tile>
  );
};

const HealthTile = ({ day }: { day: Day }) => {
  const h = day.health;
  return (
    <Tile
      title="体調"
      icon={ICON.health}
      summary={
        <span className="grid w-full grid-cols-1 gap-2 text-sm leading-tight short:leading-none">
          <Stat icon={ICON.weight} label="体重">
            {h?.weight_kg ? <Amount value={h.weight_kg} unit="kg" /> : !h?.body_fat_pct && "—"}
            {h?.body_fat_pct && (
              <span className="num text-xs text-sub">
                <span className="sr-only">体脂肪率</span>
                {h.weight_kg && "・"}
                {h.body_fat_pct}%
              </span>
            )}
          </Stat>
          <Stat icon={ICON.sleep} label="睡眠">
            {h?.sleep_hours ? <Amount value={h.sleep_hours} unit="時間" /> : "—"}
          </Stat>
          <Stat icon={FACES[(h?.condition ?? 3) - 1] ?? FACES[2]} label="体調">
            {/* 長いメモは省略し、開いて読む */}
            <span className="block truncate">
              {[h?.condition ? CONDITIONS[h.condition] : "—", h?.note].filter(Boolean).join("・")}
            </span>
          </Stat>
        </span>
      }
    >
      <HealthForm day={day} />
    </Tile>
  );
};

/** いちばん近い予定だけを見せ、押すとその日の予定をすべて出す */
const Calendar = ({ date }: { date: string }) => {
  const { data, error } = useCalendar(date);
  const [open, setOpen] = useState(false);
  const failed = error !== null || data?.status === "error";
  if (!failed && data?.status !== "ok") return null;
  const events = failed ? [] : (data?.events ?? []);
  const next =
    date === today() ? (events.find((e) => (e.end ?? "") > timeNow()) ?? events[0]) : events[0];
  const text = (e: (typeof events)[number]) =>
    `${e.start ? `${e.start}〜${e.end}` : "終日"} ${e.title}`;
  return (
    <>
      <button
        type="button"
        className={`min-h-12 w-full truncate text-right text-xs tabular-nums ${failed ? "text-alert" : "text-sub"}`}
        onClick={() => setOpen(true)}
      >
        {failed
          ? "カレンダーを読めません"
          : next
            ? `${events.length > 1 ? `予定${events.length}件 ` : ""}${text(next)}`
            : "他の予定なし"}
      </button>
      <Modal title="この日の他の予定" open={open} onClose={() => setOpen(false)}>
        {failed ? (
          <p role="alert" className="text-sm text-alert">
            Google カレンダーを読めませんでした。続く場合は設定から接続し直してください。
          </p>
        ) : (
          <ul className="grid gap-2 text-sm tabular-nums">
            {events.length === 0 && <li>なし</li>}
            {events.map((e, i) => (
              <li key={i}>{text(e)}</li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
};

/** 目標まであとどれだけか。いちばん先に足りないものを 1 つだけ */
const remaining = (day: Day, goals: Goals, weekMinutes: number) => {
  const minutes = (goals.weekly_minutes ?? 0) - weekMinutes;
  const protein = Math.ceil((goals.protein_g ?? 0) - day.intake_protein_g);
  if (minutes > 0) return `今週の運動 あと${minutes}分`;
  if (protein > 0) return `たんぱく質 あと${protein}g`;
  return goals.weekly_minutes === null ? "" : "今週の運動は目標達成";
};

const weekMinutesOf = (days: Day[], date: string) => {
  const week = weekOf(date);
  return days
    .filter((d) => week.includes(d.date))
    .flatMap((d) => d.workouts.filter((w) => w.status === "done"))
    .reduce((sum, w) => sum + w.minutes, 0);
};

interface DateProps {
  date: string;
  onSelect: (date: string) => void;
}

/** 「今日」の見出し。日付が変わっても、ボタンの位置は動かさない */
export const DayHeader = ({
  date,
  onSelect,
  headingRef,
}: DateProps & { headingRef: RefObject<HTMLHeadingElement | null> }) => {
  const { data } = useDays(date);
  const day = data?.days.find((d) => d.date === date);
  const isToday = date === today();
  const label = formatDate(date);
  const title = (
    <span
      key={date}
      className="block animate-fade text-head"
      // 左右のボタンに重ならない大きさまでにする。年が付くと長い
      style={{
        fontSize: `min(1.125rem, (100vw - 200px) / ${label.length > 10 ? 8 : 5.5})`,
      }}
    >
      {label}
    </span>
  );
  return (
    <>
      <button className="btn-icon" aria-label="前の日" onClick={() => onSelect(addDays(date, -1))}>
        <Icon path={ICON.left} />
      </button>
      <div className="min-w-0 flex-1 text-center">
        <h1 ref={headingRef} tabIndex={-1} className="rounded-2xl font-bold">
          {isToday ? (
            title
          ) : (
            <button className="min-h-12 w-full rounded-2xl" onClick={() => onSelect(today())}>
              {title}
              <span className="block text-xs font-semibold text-accent">今日へ戻る</span>
            </button>
          )}
        </h1>
        <p role="status" className="text-xs text-sub">
          {data?.stored
            ? "前回の内容・更新中"
            : data && day && isToday && remaining(day, data.goals, weekMinutesOf(data.days, date))}
        </p>
      </div>
      <button className="btn-icon" aria-label="次の日" onClick={() => onSelect(addDays(date, 1))}>
        <Icon path={ICON.right} />
      </button>
    </>
  );
};

/** 続けて週を送り、まだ読めていない日に来た間も、目標の輪を残すための空の値 */
const NO_DAY: Day = {
  date: "",
  meals: [],
  workouts: [],
  health: null,
  intake_kcal: 0,
  intake_protein_g: 0,
  unestimated_meals: 0,
  burned_kcal: 0,
};

/** 運動の無い今日に、器具なしのメニューを 1 つすすめる */
const Suggestion = ({
  condition,
  disabled,
  onPick,
}: {
  condition?: number | null;
  disabled: boolean;
  onPick: (menu: WorkoutMenu) => void;
}) => {
  const { data: history } = useHistory();
  if (!history) return null;
  const date = today();
  const { menu: base, reason } = recommendMenu(history, date, condition);
  const menu = progressMenu(base, history, date);
  return (
    <button
      className="btn mb-2 grid h-auto w-full justify-items-start py-2 text-left @max-[20rem]:rounded-3xl"
      disabled={disabled}
      onClick={() => onPick(menu)}
    >
      <span className="flex w-full items-center gap-2 @max-[20rem]:flex-wrap">
        <span className="shrink-0 rounded-full bg-accent px-2 text-xs text-on-accent">
          おすすめ
        </span>
        <span className="truncate font-bold">{menu.title}</span>
        <span className="ml-auto shrink-0">
          <Stat icon={ICON.time} label="時間">
            <Amount value={menu.minutes} unit="分" />
          </Stat>
        </span>
      </span>
      <span className="flex w-full gap-2 text-xs narrow:flex-wrap">
        <span className="min-w-0 font-normal text-sub">{reason}</span>
        <span className="ml-auto shrink-0 text-accent">予定に入れる</span>
      </span>
    </button>
  );
};

/** 昨日から 7 日前までに残っている予定を、今日に移すか見送る */
const Leftover = ({
  workout,
  disabled,
  onMove,
  onSkip,
}: {
  workout: Workout;
  disabled: boolean;
  onMove: () => void;
  onSkip: () => void;
}) => (
  <div className="mb-2 grid gap-2 rounded-2xl border border-line bg-glass p-2">
    <p className="text-sm font-semibold">
      {formatDate(workout.date)} の『{workout.title}』がまだです
    </p>
    <div className="grid grid-cols-2 gap-2">
      <button className="btn-primary" disabled={disabled} onClick={onMove}>
        今日に移す
      </button>
      <button className="btn" disabled={disabled} onClick={onSkip}>
        見送る
      </button>
    </div>
  </div>
);

export const Today = ({ date, onSelect }: DateProps) => {
  const [dialog, setDialog] = useState<"plan" | "record" | "muse" | null>(null);
  const [leftoverBusy, setLeftoverBusy] = useState(false);
  const [leftoverError, setLeftoverError] = useState<Error | null>(null);
  const { data, error } = useDays(date);
  const add = useAction("addWorkout");
  const patch = useAction("patchWorkout");
  const remove = useAction("deleteWorkout");
  const plan = ({ title, minutes, exercises }: WorkoutMenu) => {
    // 開いたまま日をまたいだら、昨日に入れずに今日を見せる
    if (date !== today()) {
      onSelect(today());
      return;
    }
    setLeftoverError(null);
    add.mutate(
      { title, minutes, exercises, date, status: "planned" },
      {
        onSuccess: ({ id }) =>
          showToast("今日の予定に入れました", {
            label: "取り消す",
            run: () => remove.mutateAsync(id),
          }),
      },
    );
  };
  const moveLeftover = async (w: Workout) => {
    if (date !== today()) {
      onSelect(today());
      return;
    }
    setLeftoverBusy(true);
    setLeftoverError(null);
    try {
      const { id } = await add.mutateAsync({
        title: w.title,
        minutes: w.minutes,
        kcal: w.kcal,
        exercises: w.exercises,
        date,
        status: "planned",
      });
      try {
        await patch.mutateAsync({ id: w.id, status: "skipped" });
      } catch {
        setLeftoverError(
          new Error(
            `今日の予定に入れましたが、${formatDate(w.date)} の元の予定は残っています。必要に応じて見送りにしてください`,
          ),
        );
        return;
      }
      showToast("今日に移しました", {
        label: "取り消す",
        run: async () => {
          await remove.mutateAsync(id);
          await patch.mutateAsync({ id: w.id, status: "planned" });
        },
      });
    } catch {
      // add.error に表示される
    } finally {
      setLeftoverBusy(false);
    }
  };
  const skipLeftover = async (w: Workout) => {
    if (date !== today()) {
      onSelect(today());
      return;
    }
    setLeftoverBusy(true);
    setLeftoverError(null);
    try {
      await patch.mutateAsync({ id: w.id, status: "skipped" });
      showToast("見送りにしました", {
        label: "取り消す",
        run: () => patch.mutateAsync({ id: w.id, status: "planned" }),
      });
    } catch {
      // patch.error に表示される
    } finally {
      setLeftoverBusy(false);
    }
  };
  // 記録の読み込みを待たず、同時に読み始める。表示は Calendar で行う
  useCalendar(date);
  const day = data?.days.find((d) => d.date === date);
  const leftover =
    data && date === today() && day?.workouts.length === 0
      ? pickLeftover(data.days, date, hasSessionProgress)
      : null;
  const actions = [
    ...(date <= today()
      ? [{ label: "した運動を記録", icon: ICON.check, onSelect: () => setDialog("record") }]
      : []),
    { label: "予定を追加", icon: ICON.today, onSelect: () => setDialog("plan") },
    { label: "Muse に相談", icon: ICON.chat, onSelect: () => setDialog("muse") },
  ];

  // 日付で動かすのは運動・食事・体調だけ。週のグラフと目標の輪は、その場で値と印が変わる
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useEnter(content, date);
  const swipe = useSwipe(
    () => onSelect(addDays(date, -1)),
    () => onSelect(addDays(date, 1)),
    { targetRef: content, indicatorRef: root },
  );

  return (
    <div ref={root} className="flex grow flex-col gap-2 md:gap-4" {...swipe}>
      <ErrorText error={error} />
      {!data && !error && <Skeleton />}
      {data && (
        // 古い内容をもとに記録や変更をしないよう、最新が届くまでは見るだけにする
        <div
          className="flex grow flex-col gap-2 md:gap-4 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
          inert={data.stored}
        >
          <div className="grid content-start gap-2 md:gap-4">
            <WeekStrip days={data.days} date={date} onSelect={onSelect} />
            <Progress date={date} days={data.days} day={day ?? NO_DAY} goals={data.goals} />
          </div>

          {day ? (
            <div ref={content} className="flex min-w-0 grow flex-col gap-2 md:gap-4">
              <section className="panel relative z-10 flex grow flex-col py-2">
                <header className="flex items-center gap-2">
                  <h2 className="with-icon shrink-0 font-bold">
                    <span className="text-accent">
                      <Icon small path={ICON.exercise} />
                    </span>
                    運動{day.workouts.length > 1 && ` ${day.workouts.length}件`}
                  </h2>
                  <div className="min-w-0 flex-1">
                    <Calendar key={date} date={date} />
                  </div>
                  <Menu label="運動の追加と相談" icon={ICON.add} items={actions} />
                </header>
                {/* 残りの高さに収め、入りきらない運動だけをこの中でスクロールする */}
                <div className="-mx-4 h-0 narrow:h-auto min-h-28 grow touch-pan-y px-4 short:min-h-20 divide-y divide-line overflow-y-auto">
                  {day.workouts.length === 0 && (
                    <div>
                      <div className="grid grid-cols-2 gap-2 py-2 narrow:grid-cols-1">
                        {actions.map((a, i) => (
                          <button
                            key={a.label}
                            // 小さい iPhone では 1 段に収める。Muse への相談は＋からも開ける
                            className={`with-icon short:*:[svg]:hidden ${
                              i === 0
                                ? "btn-primary col-span-full short:col-span-1"
                                : "btn last:even:col-span-full short:last:even:col-span-1 short:nth-3:hidden"
                            }`}
                            onClick={a.onSelect}
                          >
                            <Icon small path={a.icon} />
                            {a.label}
                          </button>
                        ))}
                      </div>
                      {date === today() &&
                        (leftover ? (
                          <Leftover
                            workout={leftover}
                            disabled={
                              leftoverBusy ||
                              add.isPending ||
                              patch.isPending ||
                              data.stored ||
                              error !== null
                            }
                            onMove={() => void moveLeftover(leftover)}
                            onSkip={() => void skipLeftover(leftover)}
                          />
                        ) : (
                          // 読み直しに失敗した一覧は古いことがあり、二重に登録してしまう
                          <Suggestion
                            condition={day.health?.condition}
                            disabled={add.isPending || error !== null}
                            onPick={plan}
                          />
                        ))}
                    </div>
                  )}
                  <ErrorText error={leftoverError ?? add.error ?? patch.error} />
                  {day.workouts.map((w) => (
                    <WorkoutRow key={w.id} workout={w} only={day.workouts.length === 1} />
                  ))}
                </div>
              </section>
              <div className="grid grid-cols-2 gap-2 narrow:grid-cols-1 md:gap-4">
                <Meals key={`meals-${date}`} day={day} status={data.housekeeper} />
                <HealthTile key={`health-${date}`} day={day} />
              </div>
              <AddWorkout
                key={date}
                date={date}
                condition={day.health?.condition}
                done={dialog === "record"}
                open={dialog === "plan" || dialog === "record"}
                onClose={() => setDialog(null)}
              />
              <MuseExchange
                data={data}
                date={date}
                open={dialog === "muse"}
                onClose={() => setDialog(null)}
              />
            </div>
          ) : (
            !error && (
              <div className="h-0 min-h-60 grow overflow-hidden">
                <Skeleton />
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};
