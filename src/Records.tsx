import { type ComponentProps, type ReactNode, useId, useRef, useState } from "react";

import { BODY_FIELDS } from "../shared/body.ts";
import type { Day, Exercise, Workout } from "../shared/schema.ts";
import { activity } from "./activity.ts";
import { addDays, formatDate, today, useAction, useHistory, useRecentDays } from "./api.ts";
import { BestTile } from "./BestTile.tsx";
import { BodyMap } from "./BodyMap.tsx";
import { Chart } from "./Chart.tsx";
import { ErrorText } from "./ErrorText.tsx";
import { copyOf } from "./exercises.ts";
import { HistorySearch } from "./HistorySearch.tsx";
import { GROUPS } from "./howto.ts";
import { ICON } from "./icons.ts";
import { MilestoneTile } from "./MilestoneTile.tsx";
import { MonthTile } from "./MonthTile.tsx";
import { muscleBalance } from "./muscleBalance.ts";
import { type HowToFilter, musclesFromGroups } from "./muscles.ts";
import { showToast } from "./toast.ts";
import {
  Accordion,
  Amount,
  CountUp,
  Icon,
  Metric,
  Modal,
  Segmented,
  Skeleton,
  Stat,
  Tile,
} from "./ui.tsx";
import { WeekCompareTile } from "./WeekCompareTile.tsx";
import { type WeightForecast, weightForecast } from "./weightForecast.ts";

interface OpenDay {
  onOpenDay: (date: string) => void;
}

interface OpenHowTo {
  onOpenHowTo: (filter: HowToFilter) => void;
}

const PERIODS = [7, 30, 90] as const;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[], digits = 0) =>
  values.length === 0 ? null : Number((sum(values) / values.length).toFixed(digits));

const minutesOf = (d: Day) =>
  sum(d.workouts.filter((w) => w.status === "done").map((w) => w.minutes));

/** 90 日の棒は細すぎて読めないので、週ごとにまとめる。7 日に満たない最初の週は合計が比べられないので除く */
const bucket = (days: Day[]) => {
  if (days.length <= 31) return days.map((d) => ({ label: formatDate(d.date), days: [d] }));
  const weeks = [];
  for (let end = days.length; end >= 7; end -= 7) {
    const week = days.slice(end - 7, end);
    weeks.unshift({ label: `${formatDate(week[0]?.date ?? "")}〜`, days: week });
  }
  return weeks;
};

/** 一覧では小さなグラフ、押すと日ごとの値をたどれる大きなグラフ */
const ChartTile = ({ icon, ...props }: ComponentProps<typeof Chart> & { icon: string }) => (
  <Tile lazy title={props.title} icon={icon} summary={<Chart {...props} mini />}>
    <Chart {...props} />
  </Tile>
);

const ActivityGrid = ({
  calendar,
  end,
}: {
  calendar: ReturnType<typeof activity>["calendar"];
  end: string;
}) => (
  <span aria-hidden="true" className="grid w-full grid-flow-col grid-cols-12 grid-rows-7">
    {calendar.flat().map((d) => (
      <span
        key={d.date}
        className={`aspect-square rounded-sm border border-panel ${
          d.minutes === null
            ? ""
            : d.minutes === 0
              ? "bg-line/40"
              : d.minutes < 30
                ? "bg-accent/30"
                : d.minutes < 60
                  ? "bg-accent/60"
                  : "bg-accent"
        } ${d.date === end ? "outline -outline-offset-1 outline-ink" : ""}`}
      />
    ))}
  </span>
);

/** ほかのタブを開く、文字のボタン */
const LINK =
  "min-h-12 min-w-12 text-left font-semibold underline decoration-accent decoration-dotted decoration-2 underline-offset-4";

/** 押すと、その日を「今日」タブで開く */
const DateButton = ({
  date,
  children,
  onOpenDay,
}: { date: string; children: ReactNode } & OpenDay) => (
  <button type="button" className={LINK} onClick={() => onOpenDay(date)}>
    {children}
  </button>
);

const ActivityTile = ({ onOpenDay }: OpenDay) => {
  const { data: history, error } = useHistory();
  const add = useAction("addWorkout");
  const remove = useAction("deleteWorkout");
  const pendingRef = useRef(false);
  const plan = (w: Workout, closeDialog: () => void) => {
    if (pendingRef.current || add.isPending) return;
    pendingRef.current = true;
    add.mutate(
      { ...copyOf(w), date: today(), status: "planned" },
      {
        onSuccess: ({ id }) => {
          closeDialog();
          showToast("今日の予定に入れました", {
            label: "取り消す",
            run: () => remove.mutateAsync(id),
          });
        },
        onSettled: () => {
          pendingRef.current = false;
        },
      },
    );
  };
  const end = today();
  const result = activity(history ?? [], end);
  const streak = result.streak > 0 ? `${result.streak}週つづいています` : "今週から始めましょう";
  const activeDays = result.calendar.flat().filter((d) => d.minutes !== null && d.minutes >= 1);
  const status = error ? (
    <ErrorText error={error} />
  ) : !history ? (
    <span className="text-sm text-sub">読み込み中</span>
  ) : null;
  return (
    <Tile
      lazy
      title="運動した日"
      icon={ICON.today}
      summary={
        <span className="grid w-full gap-2">
          {status ?? <span className="num text-sm font-bold">{streak}</span>}
          <ActivityGrid calendar={result.calendar} end={end} />
          <span className="text-note text-sub">直近12週</span>
        </span>
      }
    >
      {status ?? (
        <>
          <dl className="grid grid-cols-2 gap-4">
            {[
              ["今週の運動", `${result.thisWeek}日`],
              ["履歴内の最長", `${result.longest}週`],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-sub">{label}</dt>
                <dd className="num text-figure">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm font-bold">{streak}</p>
          <div className="flex items-start gap-2">
            <div aria-hidden="true" className="grid self-stretch grid-rows-7 text-xs text-sub">
              {["月", "火", "水", "木", "金", "土", "日"].map((day) => (
                <span key={day} className="grid items-center">
                  {day}
                </span>
              ))}
            </div>
            <ActivityGrid calendar={result.calendar} end={end} />
          </div>
          <Accordion title="数え方と色の見かた">
            <p className="text-body text-sub">
              週に1日以上の運動で1週。今週がまだでも、先週までの続きは残ります。
              左から月曜はじまりの12週。枠は今日、濃さは1〜29分・30〜59分・60分以上です。
              未来の日は空欄です。集計は直近300件の履歴内で、古い記録を含まない場合があります。
            </p>
          </Accordion>
          {!result.hasRecords && (
            <p className="text-sm text-sub">運動を実施すると、ここに運動した日が並びます。</p>
          )}
          {history && history.length > 0 && (
            <HistorySearch
              history={history}
              onPlan={plan}
              planning={add.isPending}
              planError={add.error}
              renderDate={(date) => (
                <DateButton date={date} onOpenDay={onOpenDay}>
                  <time dateTime={date}>{formatDate(date)}</time>
                </DateButton>
              )}
            />
          )}
          {activeDays.length > 0 && (
            <section className="grid gap-2">
              <h3 className="text-sm font-bold">日ごとの運動時間</h3>
              <p className="text-xs text-sub">日付を押すと、その日の内容を開きます。</p>
              <dl className="divide-y divide-line">
                {activeDays.toReversed().map((d) => (
                  <div key={d.date} className="flex items-center justify-between gap-2 text-sm">
                    <dt>
                      <DateButton date={d.date} onOpenDay={onOpenDay}>
                        <time dateTime={d.date}>{formatDate(d.date)}</time>
                      </DateButton>
                      {d.date === end ? " 今日" : ""}
                    </dt>
                    <dd className="num">{d.minutes}分</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </>
      )}
    </Tile>
  );
};

const Summary = ({ days, goalWeight }: { days: Day[]; goalWeight: number | null }) => {
  const done = days.flatMap((d) => d.workouts.filter((w) => w.status === "done"));
  const weights = days.flatMap((d) => d.health?.weight_kg ?? []);
  const first = weights[0];
  const last = weights.at(-1);
  const change = first !== undefined && last !== undefined ? last - first : null;
  const sleep = mean(
    days.flatMap((d) => d.health?.sleep_hours ?? []),
    1,
  );
  const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
  const items: [string, string, ReactNode, string][] = [
    [ICON.exercise, "運動", <CountUp value={done.length} />, "回"],
    [ICON.time, "運動時間", <CountUp value={sum(done.map((w) => w.minutes))} />, "分"],
    [ICON.weight, "体重の変化", change === null ? "—" : signed(change), "kg"],
    goalWeight !== null && last !== undefined
      ? [ICON.goal, "目標体重まで", signed(goalWeight - last), "kg"]
      : [ICON.sleep, "平均の睡眠", sleep === null ? "—" : `${sleep}`, "時間"],
  ];
  return (
    <ul className="panel grid grid-cols-2 gap-2 py-2 narrow:grid-cols-1 md:grid-cols-4">
      {items.map(([icon, label, value, unit]) => (
        <li key={label}>
          <Metric {...{ icon, label, value, unit }} />
        </li>
      ))}
    </ul>
  );
};

const METRICS = [
  { key: "weight_kg", label: "重量", unit: "kg" },
  { key: "reps", label: "回数", unit: "回" },
  { key: "minutes", label: "時間", unit: "分" },
] as const;

const MuscleTile = ({ days, length, onOpenHowTo }: { days: Day[]; length: number } & OpenHowTo) => {
  const { data: history, error } = useHistory();
  const end = today();
  const rows = muscleBalance(
    days.flatMap((d) => d.workouts),
    history ?? [],
    addDays(end, 1 - length),
    end,
  );
  const levels = musclesFromGroups(rows);
  const lastLabel = (last: string | null) => {
    if (last === null) return error ? "取得できません" : history ? "記録なし" : "読み込み中";
    const ago = Math.round((Date.parse(end) - Date.parse(last)) / 86_400_000);
    return `${ago === 0 ? "今日" : `${ago}日前`}（${formatDate(last)}）`;
  };
  return (
    <Tile
      lazy
      icon={ICON.person}
      title="鍛えた部位"
      summary={
        <span className="grid w-full gap-2 text-xs">
          <span className="flex flex-col items-center gap-2 md:flex-row">
            <BodyMap levels={levels} className="w-16 shrink-0" />
            <span className="grid w-full min-w-0 grow gap-2">
              {rows.slice(0, 4).map((r) => (
                <span
                  key={r.group}
                  className={`flex flex-wrap items-baseline justify-between gap-x-2 ${r.sets === 0 ? "text-sub" : ""}`}
                >
                  <span>{r.group}</span>
                  <span className={`num ${r.sets > 0 ? "font-bold" : ""}`}>
                    {r.sets}
                    <span className="sr-only">セット</span>
                  </span>
                </span>
              ))}
            </span>
          </span>
          <span className="text-sub">直近{length}日・セット数</span>
        </span>
      }
    >
      <BodyMap levels={levels} labels className="mx-auto w-full max-w-72" onSelect={onOpenHowTo} />
      <p className="text-sm text-sub">
        直近{length}日の完了した運動。セット数のない種目は1セットです。
        図や部位の名前を押すと、効く種目を「やり方」で開きます。
      </p>
      {[
        { title: "筋トレ", items: rows.slice(0, 4) },
        { title: "有酸素・ストレッチ、その他", items: rows.slice(4) },
      ].map(({ title, items }) => (
        <section key={title} className="grid gap-2">
          <h3 className="text-sm font-bold">{title}</h3>
          <dl className="grid gap-2">
            {items.map((r) => {
              const group = GROUPS.find((g) => g === r.group);
              return (
                <div
                  key={r.group}
                  className={`flex flex-wrap items-center justify-between gap-2 ${r.sets === 0 ? "text-sub" : ""}`}
                >
                  <dt className="text-sm">
                    {group ? (
                      <button type="button" className={LINK} onClick={() => onOpenHowTo(group)}>
                        {group}
                      </button>
                    ) : (
                      r.group
                    )}
                  </dt>
                  <dd className="text-right text-sm">
                    <span className={`num ${r.sets > 0 ? "font-bold" : ""}`}>{r.sets}セット</span>
                    <span className="block text-xs text-sub">最後の実施: {lastLabel(r.last)}</span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
      <p className="text-xs text-sub">
        有酸素・ストレッチは筋トレと分けて表示します。部位が分からない種目は「その他」です。
        最後の実施日は直近300件の履歴と表示期間の記録から探します。
      </p>
      <ErrorText error={error} />
    </Tile>
  );
};

/** 種目ごとの伸び。期間の切り替えとは関係なく、記録のある回をすべて並べる */
const ExerciseProgress = () => {
  const { data: history = [], isPending, error } = useHistory();
  const [selected, setSelected] = useState("");
  const all = history.flatMap((w) =>
    w.exercises.map((e): Exercise & { date: string } => ({
      ...e,
      // ランニングなど 1 種目だけの運動は、種目に時間が無くても運動の時間がその種目の時間
      minutes: e.minutes ?? (w.exercises.length === 1 && !e.reps ? w.minutes : null),
      date: w.date,
    })),
  );
  const count = (name: string) => all.filter((e) => e.name === name).length;
  const names = [...new Set(all.map((e) => e.name))].sort((a, b) => count(b) - count(a));
  const name = names.includes(selected) ? selected : names[0];
  if (name === undefined) {
    return (
      <Tile
        title="種目の伸び"
        icon={ICON.exercise}
        summary={
          error ? (
            <ErrorText error={error} />
          ) : (
            <span className="text-sm text-sub">{isPending ? "読み込み中" : "記録なし"}</span>
          )
        }
      >
        <p className="text-body text-sub">種目を記録した運動が増えると、ここに伸びが出ます。</p>
      </Tile>
    );
  }
  const rows = all.filter((e) => e.name === name).toReversed();
  const metric = METRICS.find((m) => rows.some((r) => r[m.key])) ?? METRICS[0];
  const best = Math.max(...rows.map((r) => r[metric.key] ?? 0));
  const chart = {
    title: metric.label,
    unit: metric.unit,
    kind: "line",
    note: best > 0 ? `これまでの最高 ${best}${metric.unit}` : undefined,
    points: rows.map((r) => ({ label: formatDate(r.date), value: r[metric.key] ?? null })),
  } as const;
  return (
    <Tile lazy title={name} icon={ICON.exercise} summary={<Chart key={name} {...chart} mini />}>
      <label className="grid gap-2 text-sm font-semibold">
        種目の伸び
        <select
          className="field font-normal"
          value={name}
          onChange={(e) => setSelected(e.target.value)}
        >
          {names.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <Chart key={name} {...chart} />
    </Tile>
  );
};

const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;

const forecastSummary = (forecast: WeightForecast): string | null => {
  switch (forecast.status) {
    case "no_goal":
      return null;
    case "forecast":
      return `${forecast.periodLabel}（目安）`;
    case "achieved":
      return "目標達成";
    case "insufficient":
      return "記録がまだ足りません";
    case "flat":
      return "ほぼ横ばい";
    case "opposite":
      return "目標と逆向きの変化";
    case "far":
      return "1年以上先";
  }
};

/** 体重の一覧の絵から、体重計で測ったほかの項目もたどれるようにする */
const BodyTile = ({
  days,
  weight,
  goalWeight,
}: {
  days: Day[];
  weight: ComponentProps<typeof Chart>;
  goalWeight: number | null;
}) => {
  const [selected, setSelected] = useState("");
  const recent = useRecentDays(30);
  const forecast = recent.days ? weightForecast(recent.days, goalWeight, today()) : null;
  const summaryNote =
    goalWeight === null
      ? null
      : recent.error
        ? "目安を取得できません"
        : forecast
          ? forecastSummary(forecast)
          : "読み込み中";
  const field = BODY_FIELDS.find((f) => f.key === selected);
  const last = days.findLast((d) => BODY_FIELDS.some((f) => d.health?.[f.key]));
  const { weight_kg, body_fat_pct, lean_mass_kg } = last?.health ?? {};
  // 除脂肪体重があれば引き算のほうが体重計の表示に合う（体脂肪率は丸めた値）
  const lean = lean_mass_kg ?? (body_fat_pct && weight_kg && weight_kg * (1 - body_fat_pct / 100));
  const fat = weight_kg && lean ? Number((weight_kg - lean).toFixed(1)) : null;
  const values = [
    ...BODY_FIELDS.map((f) => ({ ...f, value: last?.health?.[f.key] ?? null })),
    { label: "体脂肪量", unit: "kg", value: fat },
  ].filter((v) => v.value !== null);
  return (
    <Tile
      lazy
      title="体重・体組成"
      icon={ICON.weight}
      summary={
        <span className="grid w-full grid-cols-1 gap-2">
          <Chart {...weight} mini />
          {summaryNote && (
            <span className="text-note text-sub">
              <Stat icon={ICON.goal} label="目標体重の目安">
                {summaryNote}
              </Stat>
            </span>
          )}
        </span>
      }
    >
      <label className="grid gap-2 text-xs text-sub">
        グラフの項目
        <select
          className="field text-ink"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">体重</option>
          {BODY_FIELDS.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      {field ? (
        <Chart
          key={field.key}
          title={field.label}
          unit={field.unit}
          kind="line"
          points={days.map((d) => ({
            label: formatDate(d.date),
            value: d.health?.[field.key] ?? null,
          }))}
        />
      ) : (
        <Chart {...weight} />
      )}
      {goalWeight !== null && (
        <section className="grid gap-2 border-t border-line pt-4">
          <h3 className="text-xs text-sub">目標体重の目安（{goalWeight.toFixed(1)}kg）</h3>
          {recent.error ? (
            <ErrorText error={recent.error} />
          ) : !forecast ? (
            <p role="status" className="text-body text-sub">
              読み込み中
            </p>
          ) : (
            <>
              {forecast.status === "forecast" && (
                <>
                  <p className="text-figure">{forecast.periodLabel}</p>
                  <p className="text-note text-sub">
                    直近28日のペース（
                    <Amount value={signed(forecast.weeklyRate)} unit="kg/週" />
                    ）からの目安
                  </p>
                  {forecast.rapidLoss && (
                    <p className="text-note text-sub">
                      減り方が少し急です。体調を見ながら無理のないペースで。
                    </p>
                  )}
                </>
              )}
              {forecast.status === "achieved" && (
                <>
                  <p className="text-sm font-bold">達成</p>
                  <p className="text-note text-sub">
                    直近28日の傾きから見た今の値（
                    <Amount value={forecast.current.toFixed(1)} unit="kg" />
                    ）が目標に届いています。
                  </p>
                </>
              )}
              {forecast.status === "insufficient" && (
                <p className="text-body text-sub">
                  記録が足りず、目安を出せません。直近28日に7日以上、最初と最後の間が14日以上の記録があると出ます。
                </p>
              )}
              {forecast.status === "flat" && (
                <p className="text-body text-sub">
                  直近28日はほぼ横ばい（
                  <Amount value={signed(forecast.weeklyRate)} unit="kg/週" />
                  ）のため、時期は出していません。
                </p>
              )}
              {forecast.status === "opposite" && (
                <p className="text-body text-sub">
                  直近28日は目標と逆向き（
                  <Amount value={signed(forecast.weeklyRate)} unit="kg/週" />
                  ）のため、時期は出していません。
                </p>
              )}
              {forecast.status === "far" && (
                <p className="text-body text-sub">
                  今のペース（
                  <Amount value={signed(forecast.weeklyRate)} unit="kg/週" />
                  ）では1年以上先になるため、時期は出していません。
                </p>
              )}
            </>
          )}
        </section>
      )}
      {last ? (
        <section className="grid gap-2 border-t border-line pt-4">
          <h3 className="text-xs text-sub">{formatDate(last.date)} に体重計で測った値</h3>
          <dl className="grid grid-cols-3 gap-4 narrow:grid-cols-2">
            {values.map((v) => (
              <div key={v.label}>
                <dt className="text-xs text-sub">{v.label}</dt>
                <dd>
                  <span className="num text-xl font-bold">{v.value?.toLocaleString()}</span>
                  <span className="text-xs text-sub">{v.unit}</span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : (
        <p className="text-body text-sub">
          体脂肪率などは、ヘルスケアから届くか、「今日」の体調の「体重計で測った値」に入れると出ます。
        </p>
      )}
    </Tile>
  );
};

/** カードのまとまり。side は見出しの横に置く操作で、このまとまりだけに効く */
const Section = ({
  title,
  icon,
  side,
  children,
}: {
  title: string;
  icon: string;
  side?: ReactNode;
  children: ReactNode;
}) => {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid grid-cols-1 gap-2 md:gap-4">
      <div className="flex flex-wrap items-center gap-2 md:gap-4">
        <h2 id={id} className="with-icon shrink-0 text-head">
          <span className="text-accent">
            <Icon small path={icon} />
          </span>
          {title}
        </h2>
        {side && <div className="flex grow items-center gap-2 md:gap-4">{side}</div>}
      </div>
      {children}
    </section>
  );
};

export const Records = ({ onOpenDay, onOpenHowTo }: OpenDay & OpenHowTo) => {
  const [length, setLength] = useState<(typeof PERIODS)[number]>(30);
  const { days, goals, mealsFailed, error } = useRecentDays(length);
  const [table, setTable] = useState(false);
  const buckets = bucket(days ?? []);
  const weekly = length === 90;
  const weights = days?.map((d) => d.health?.weight_kg ?? null) ?? [];
  const average = (pick: (d: Day) => number | null | undefined, digits = 0) =>
    buckets.map((b) => ({
      label: b.label,
      value: mean(
        b.days.flatMap((d) => pick(d) ?? []),
        digits,
      ),
    }));
  return (
    <div className="grid grid-cols-1 gap-4 md:gap-6">
      <Section
        title="推移"
        icon={ICON.records}
        side={
          <>
            <div className="grow md:max-w-sm">
              <Segmented
                legend="期間"
                hideLegend
                name="period"
                options={PERIODS.map((p) => ({ value: String(p), label: `${p}日` }))}
                defaultValue={String(length)}
                onChange={(value) => setLength(PERIODS.find((p) => String(p) === value) ?? 30)}
              />
            </div>
            <button
              className="btn-icon"
              aria-label="日ごとの表を開く"
              onClick={() => setTable(true)}
            >
              <Icon path={ICON.table} />
            </button>
          </>
        }
      >
        <ErrorText error={error} />
        {!days && !error && <Skeleton />}
        {mealsFailed && (
          <p role="alert" className="text-sm text-alert">
            献立を取得できない期間があり、その「食べた」は表示できません。
          </p>
        )}
        {days && goals && (
          <>
            <Summary days={days} goalWeight={goals.weight_kg} />
            <div
              key={length}
              className="grid grid-cols-2 gap-2 narrow:grid-cols-1 md:gap-4 lg:grid-cols-3"
            >
              <BodyTile
                days={days}
                goalWeight={goals.weight_kg}
                weight={{
                  title: "体重",
                  unit: "kg",
                  kind: "line",
                  note: "点は測定値、線は直近7日の平均",
                  empty: "「今日」の体調に体重を入れると出ます",
                  points: days.map((d, i) => ({
                    label: formatDate(d.date),
                    value: weights[i] ?? null,
                  })),
                  trend: weights.map((w, i) =>
                    w === null
                      ? null
                      : mean(
                          weights.slice(Math.max(0, i - 6), i + 1).flatMap((v) => v ?? []),
                          2,
                        ),
                  ),
                  goal: goals.weight_kg,
                }}
              />
              <ChartTile
                title="運動時間"
                icon={ICON.time}
                unit="分"
                kind="bar"
                note={weekly ? "週ごとの合計" : undefined}
                points={buckets.map((b) => ({ label: b.label, value: sum(b.days.map(minutesOf)) }))}
                headline={{ value: sum(days.map(minutesOf)), label: "合計" }}
                goal={weekly ? goals.weekly_minutes : null}
              />
              <ChartTile
                title="歩数"
                icon={ICON.steps}
                unit="歩"
                kind="bar"
                note={weekly ? "週ごとの1日平均" : undefined}
                points={average((d) => d.health?.steps)}
                headline={{
                  value: mean(days.flatMap((d) => d.health?.steps ?? [])),
                  label: "平均",
                }}
                empty="ヘルスケアから届くか、「今日」の体調に入れると出ます"
                goal={goals.steps}
              />
              <ChartTile
                title="睡眠"
                icon={ICON.sleep}
                unit="時間"
                kind="bar"
                note={weekly ? "週ごとの1日平均" : undefined}
                points={average((d) => d.health?.sleep_hours, 1)}
                headline={{
                  value: mean(
                    days.flatMap((d) => d.health?.sleep_hours ?? []),
                    1,
                  ),
                  label: "平均",
                }}
                empty="ヘルスケアから届くか、「今日」の体調に入れると出ます"
              />
              <ChartTile
                title="食べた"
                icon={ICON.meal}
                unit="kcal"
                kind="bar"
                note={`${weekly ? "週ごとの1日平均。" : ""}未推定の食事は含みません`}
                empty="Muse が食事の kcal を推定すると出ます"
                points={average((d) =>
                  d.meals.some((m) => m.portion > 0 && m.kcal !== null) ? d.intake_kcal : null,
                )}
                goal={goals.intake_kcal}
              />
              <MuscleTile days={days} length={length} onOpenHowTo={onOpenHowTo} />
            </div>
            <Modal title="日ごとの表" open={table} onClose={() => setTable(false)}>
              {table && (
                <div
                  className="overflow-x-auto"
                  data-swipe="off"
                  // キーボードでも横にスクロールできるようにする
                  tabIndex={0}
                  role="region"
                  aria-label="日ごとの表"
                >
                  <table className="w-full text-right text-sm whitespace-nowrap tabular-nums">
                    <caption className="pb-2 text-left text-xs text-sub">
                      日付を押すと、その日の内容を開きます。
                    </caption>
                    <thead className="text-xs text-sub">
                      <tr>
                        {[
                          "日付",
                          "体重",
                          "体脂肪",
                          "筋肉",
                          "睡眠",
                          "体調",
                          "歩数",
                          "食べた",
                          "動いた",
                        ].map((label) => (
                          <th
                            key={label}
                            scope="col"
                            className="px-2 py-2 font-semibold first:text-left"
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {days.toReversed().map((d) => (
                        <tr key={d.date}>
                          <th scope="row" className="px-2 text-left font-semibold">
                            <DateButton date={d.date} onOpenDay={onOpenDay}>
                              {formatDate(d.date)}
                            </DateButton>
                          </th>
                          <td className="px-2">{d.health?.weight_kg?.toFixed(1) ?? "—"}</td>
                          <td className="px-2">{d.health?.body_fat_pct ?? "—"}</td>
                          <td className="px-2">{d.health?.muscle_kg ?? "—"}</td>
                          <td className="px-2">{d.health?.sleep_hours ?? "—"}</td>
                          <td className="px-2">{d.health?.condition ?? "—"}</td>
                          <td className="px-2">{d.health?.steps?.toLocaleString() ?? "—"}</td>
                          <td className="px-2">
                            {d.meals.some((m) => m.portion > 0 && m.kcal !== null)
                              ? `${d.intake_kcal.toLocaleString()}${d.unestimated_meals > 0 ? "+" : ""}`
                              : "—"}
                          </td>
                          <td className="px-2">{d.burned_kcal.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="pt-2 text-note text-sub">
                    単位は kg・時間・kcal、体脂肪は %。「+」は、kcal
                    が未推定の食事が他にある日です。
                  </p>
                </div>
              )}
            </Modal>
          </>
        )}
      </Section>
      <Section title="運動" icon={ICON.exercise}>
        <div className="grid grid-cols-2 gap-2 narrow:grid-cols-1 md:gap-4 lg:grid-cols-4">
          <div className="grid grid-cols-1 lg:row-span-2">
            <ExerciseProgress />
          </div>
          <div className="grid grid-cols-1 lg:row-span-2">
            <ActivityTile onOpenDay={onOpenDay} />
          </div>
          <BestTile
            renderDate={(date) => (
              <DateButton date={date} onOpenDay={onOpenDay}>
                <time dateTime={date}>{formatDate(date)}</time>
              </DateButton>
            )}
          />
          <MilestoneTile />
        </div>
      </Section>
      <Section title="振り返り" icon={ICON.today}>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-4">
          <WeekCompareTile />
          <MonthTile onOpenHowTo={onOpenHowTo} />
        </div>
      </Section>
    </div>
  );
};
