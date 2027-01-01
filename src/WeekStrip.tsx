import { useRef } from "react";

import type { Day } from "../shared/schema.ts";
import { addDays, formatDate, today, weekOf } from "./api.ts";
import { useEnter, useSwipe } from "./swipe.ts";

const minutesOf = (day: Day | undefined, status: "done" | "planned") =>
  day?.workouts.filter((w) => w.status === status).reduce((sum, w) => sum + w.minutes, 0) ?? 0;

/**
 * 週の運動時間の棒グラフを、そのまま日付の切り替えに使う。
 * 週の中では選んだ印だけが動き、週をまたぐときだけ 7 日分が入れ替わる
 */
export const WeekStrip = ({
  days,
  date,
  onSelect,
}: {
  days: Day[];
  date: string;
  onSelect: (date: string) => void;
}) => {
  const swipe = useSwipe(
    () => onSelect(addDays(date, -7)),
    () => onSelect(addDays(date, 7)),
  );
  const week = weekOf(date).map((d) => {
    const day = days.find((x) => x.date === d);
    return { date: d, done: minutesOf(day, "done"), planned: minutesOf(day, "planned") };
  });
  const monday = week[0]?.date ?? date;
  const row = useRef<HTMLDivElement>(null);
  useEnter(row, monday);
  const max = Math.max(60, ...week.map((d) => d.done + d.planned));
  return (
    <section aria-label="この週の運動" className="panel overflow-x-clip py-2 lg:py-6">
      <div ref={row} className="@container relative grid grid-cols-7" {...swipe}>
        <span
          key={monday}
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/7 rounded-2xl bg-soft transition-transform duration-500 ease-spring in-data-dragging:transition-none"
          style={{
            transform: `translateX(calc(clamp(0, ${week.findIndex((d) => d.date === date)} + var(--drag, 0), 6) * 100%))`,
          }}
        />
        {week.map((d, i) => {
          const selected = d.date === date;
          const [, weekday] = /\((.+)\)/.exec(formatDate(d.date)) ?? [];
          return (
            <button
              key={d.date}
              aria-pressed={selected}
              aria-label={`${formatDate(d.date)} 実施 ${d.done}分 予定 ${d.planned}分`}
              className={`relative grid justify-items-center rounded-2xl lg:py-2 transition duration-300 ease-spring active:scale-90 ${selected ? "" : "hover:bg-soft/50"}`}
              onClick={() => onSelect(d.date)}
            >
              <span className="flex h-8 w-6 short:h-4 lg:h-24 flex-col justify-end border-b-2 border-line">
                {d.planned > 0 && (
                  <span
                    className="origin-bottom animate-grow rounded-t-lg border-2 border-accent"
                    style={{
                      height: `${(d.planned / max) * 100}%`,
                      minHeight: 8,
                      animationDelay: `${i * 50}ms`,
                    }}
                  />
                )}
                {d.done > 0 && (
                  <span
                    className="origin-bottom animate-grow rounded-t-lg bg-accent"
                    style={{
                      height: `${(d.done / max) * 100}%`,
                      minHeight: 8,
                      animationDelay: `${i * 50}ms`,
                    }}
                  />
                )}
              </span>
              <span className="text-xs lg:pt-2 text-sub">{weekday}</span>
              <span
                className={`num text-[length:min(1rem,9cqw)] leading-normal font-bold ${d.date === today() ? "text-accent underline decoration-2 underline-offset-4" : ""}`}
              >
                {Number(d.date.slice(8))}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
