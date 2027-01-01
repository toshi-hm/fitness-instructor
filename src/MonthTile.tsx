import { useState } from "react";

import {
  formatDate,
  today,
  useDaysRange,
  useWorkoutDaysWithEarliest,
  type WorkoutDay,
} from "./api.ts";
import { BodyMap } from "./BodyMap.tsx";
import { ErrorText } from "./ErrorText.tsx";
import { ICON } from "./icons.ts";
import { formatMonth, monthDetail, monthOf, monthSummary, shiftMonth } from "./monthReview.ts";
import { type HowToFilter, musclesFromGroups } from "./muscles.ts";
import { Accordion, Amount, Icon, Tile } from "./ui.tsx";
import { weekDifference } from "./weekCompare.ts";

const TREND = { up: "増加", down: "減少", same: "変化なし" } as const;

/** 前の月との差。向きは矢印で、読み上げには言葉で渡す */
const Difference = ({
  value,
  digits,
  unit,
}: {
  value: number | null;
  digits: number;
  unit: string;
}) => {
  const diff = weekDifference(value, digits);
  if (!diff) return <span className="num text-sub">—</span>;
  return (
    <span className="with-icon justify-end">
      <span className="text-accent">
        <Icon small path={ICON[diff.trend]} />
      </span>
      <Amount value={diff.text} unit={unit} />
      <span className="sr-only">{TREND[diff.trend]}</span>
    </span>
  );
};

const MonthContent = ({
  workoutDays,
  earliestDate,
  todayDate,
  onOpenHowTo,
}: {
  workoutDays: readonly WorkoutDay[];
  earliestDate: string | null;
  todayDate: string;
  onOpenHowTo: (filter: HowToFilter) => void;
}) => {
  const [month, setMonth] = useState(() => monthOf(todayDate));
  const summary = monthSummary(workoutDays, month, todayDate, earliestDate);
  const { data, error, isPending } = useDaysRange(summary.range.from, summary.range.to);
  const detail = data ? monthDetail(data.days, summary.range.from, summary.range.to) : null;
  const levels = detail ? musclesFromGroups(detail.muscles) : null;
  const hasBodyHighlight = levels ? Object.values(levels).some((level) => level > 0) : false;

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="btn-icon"
          aria-label="前の月"
          disabled={!summary.canPrev}
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
        >
          <Icon path={ICON.left} />
        </button>
        <p className="text-head">{formatMonth(month)}</p>
        <button
          type="button"
          className="btn-icon"
          aria-label="次の月"
          disabled={!summary.canNext}
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
        >
          <Icon path={ICON.right} />
        </button>
      </div>

      <p className="text-note text-sub">
        {summary.range.isCurrent
          ? `前月（${formatMonth(summary.range.previousMonth)}）の同じ日までと比べます`
          : `前月（${formatMonth(summary.range.previousMonth)}）と比べます`}
      </p>

      <dl className="grid grid-cols-2 gap-4 narrow:grid-cols-1">
        <div className="grid gap-2">
          <dt className="text-note text-sub">運動した日</dt>
          <dd className="grid gap-2">
            <span className="text-figure">
              <Amount value={summary.days} unit="日" />
            </span>
            <span className="text-note">
              <Difference value={summary.daysDiff} digits={0} unit="日" />
            </span>
          </dd>
        </div>
        <div className="grid gap-2">
          <dt className="text-note text-sub">合計時間</dt>
          <dd className="grid gap-2">
            <span className="text-figure">
              <Amount value={summary.minutes.toLocaleString("ja-JP")} unit="分" />
            </span>
            <span className="text-note">
              <Difference value={summary.minutesDiff} digits={0} unit="分" />
            </span>
          </dd>
        </div>
      </dl>

      {error ? (
        <ErrorText error={error} />
      ) : isPending || !detail || !levels ? (
        <p role="status" className="text-body text-sub">
          読み込み中
        </p>
      ) : summary.days === 0 && detail.weight === null ? (
        <p className="text-body text-sub">この月の記録はありません。</p>
      ) : (
        <>
          <section className="grid gap-2 border-t border-line pt-4">
            <h3 className="text-sm font-bold">体重の変化</h3>
            {detail.weight ? (
              detail.weight.change !== null ? (
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-body">
                    {formatDate(detail.weight.first.date)}{" "}
                    <Amount value={detail.weight.first.kg.toFixed(1)} unit="kg" /> →{" "}
                    {formatDate(detail.weight.last.date)}{" "}
                    <Amount value={detail.weight.last.kg.toFixed(1)} unit="kg" />
                  </span>
                  <span className="text-body">
                    <Difference value={detail.weight.change} digits={1} unit="kg" />
                  </span>
                </div>
              ) : (
                <p className="text-body text-sub">
                  {formatDate(detail.weight.first.date)}{" "}
                  <Amount value={detail.weight.first.kg.toFixed(1)} unit="kg" />
                  （1日のみのため、まだ比べられません）
                </p>
              )
            ) : (
              <p className="text-body text-sub">記録なし</p>
            )}
          </section>

          <section className="grid gap-2 border-t border-line pt-4">
            <h3 className="text-sm font-bold">よくやった種目</h3>
            {detail.topExercises.length > 0 ? (
              <ol className="divide-y divide-line">
                {detail.topExercises.map((e) => (
                  <li key={e.name} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0 truncate">{e.name}</span>
                    <span className="num shrink-0 text-sub">
                      {e.count}回・{e.sets}セット
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-body text-sub">記録なし</p>
            )}
          </section>

          <section className="grid gap-2 border-t border-line pt-4">
            <h3 className="text-sm font-bold">鍛えた部位</h3>
            {detail.muscles.some((m) => m.sets > 0) ? (
              <>
                {hasBodyHighlight && (
                  <BodyMap
                    levels={levels}
                    labels
                    className="mx-auto w-full max-w-64"
                    onSelect={onOpenHowTo}
                  />
                )}
                <dl className="grid grid-cols-2 gap-2 text-sm narrow:grid-cols-1">
                  {detail.muscles.map((m) => (
                    <div
                      key={m.group}
                      className={`flex items-baseline justify-between gap-2 ${m.sets === 0 ? "text-sub" : ""}`}
                    >
                      <dt>{m.group}</dt>
                      <dd className={`num ${m.sets > 0 ? "font-bold" : ""}`}>{m.sets}セット</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : (
              <p className="text-body text-sub">記録なし</p>
            )}
          </section>
        </>
      )}

      <Accordion title="見かた">
        <p className="text-body text-sub">
          今月は今日と同じ日までを前の月と比べます。前の月に短い月（2月や30日の月）が来るときは、その月の末日までで比べます。
          どちらかの月に運動の記録がないとき、差は「—」になります。
        </p>
      </Accordion>
    </div>
  );
};

export const MonthTile = ({ onOpenHowTo }: { onOpenHowTo: (filter: HowToFilter) => void }) => {
  const { data, error } = useWorkoutDaysWithEarliest();
  const todayDate = today();
  const currentMonth = monthOf(todayDate);
  const summary = data
    ? monthSummary(data.days, currentMonth, todayDate, data.earliest_date)
    : null;
  const status = error ? (
    <ErrorText error={error} />
  ) : !summary ? (
    <span role="status" className="text-note text-sub">
      読み込み中
    </span>
  ) : null;

  return (
    <div className="grid min-h-12">
      <Tile
        lazy
        title="1か月の振り返り"
        icon={ICON.today}
        summary={
          status ??
          (summary && (
            <span className="grid w-full grid-cols-2 gap-4 narrow:grid-cols-1">
              <span className="grid content-start justify-items-start gap-2">
                <span className="text-note text-sub">運動した日</span>
                <span className="text-figure">
                  <Amount value={summary.days} unit="日" />
                </span>
                <span className="text-note">
                  <Difference value={summary.daysDiff} digits={0} unit="日" />
                </span>
              </span>
              <span className="grid content-start justify-items-start gap-2">
                <span className="text-note text-sub">合計時間</span>
                <span className="text-figure">
                  <Amount value={summary.minutes.toLocaleString("ja-JP")} unit="分" />
                </span>
                <span className="text-note">
                  <Difference value={summary.minutesDiff} digits={0} unit="分" />
                </span>
              </span>
              <span className="col-span-full text-note text-sub">
                {formatMonth(currentMonth)}・前月の同じ日までと比較
              </span>
            </span>
          ))
        }
      >
        {status ??
          (data && (
            <MonthContent
              workoutDays={data.days}
              earliestDate={data.earliest_date}
              todayDate={todayDate}
              onOpenHowTo={onOpenHowTo}
            />
          ))}
      </Tile>
    </div>
  );
};
