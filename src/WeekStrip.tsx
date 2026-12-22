import type { Day } from "../shared/schema.ts";
import { formatDate, today, weekOf } from "./api.ts";

const minutesOf = (day: Day | undefined, status: "done" | "planned") =>
  day?.workouts.filter((w) => w.status === status).reduce((sum, w) => sum + w.minutes, 0) ?? 0;

/** 週の運動時間の棒グラフを、そのまま日付の切り替えに使う */
export const WeekStrip = ({
  days,
  goal,
  date,
  onSelect,
}: {
  days: Day[];
  goal: number | null;
  date: string;
  onSelect: (date: string) => void;
}) => {
  const week = weekOf(date).map((d) => {
    const day = days.find((x) => x.date === d);
    return { date: d, done: minutesOf(day, "done"), planned: minutesOf(day, "planned") };
  });
  const total = week.reduce((sum, d) => sum + d.done, 0);
  const max = Math.max(60, ...week.map((d) => d.done + d.planned));
  return (
    <section aria-label="この週の運動" className="grid gap-2">
      <div className="grid grid-cols-7 gap-1">
        {week.map((d) => {
          const selected = d.date === date;
          const [, weekday] = /\((.+)\)/.exec(formatDate(d.date)) ?? [];
          return (
            <button
              key={d.date}
              aria-pressed={selected}
              aria-label={`${formatDate(d.date)} 実施 ${d.done}分 予定 ${d.planned}分`}
              className={`grid justify-items-center gap-1 rounded-xl py-2 ${selected ? "bg-soft" : ""}`}
              onClick={() => onSelect(d.date)}
            >
              <span className="flex h-16 w-5 flex-col justify-end gap-0.5 border-b-2 border-line">
                {d.planned > 0 && (
                  <span
                    className="rounded-t border-2 border-accent"
                    style={{ height: `${(d.planned / max) * 100}%`, minHeight: 6 }}
                  />
                )}
                {d.done > 0 && (
                  <span
                    className="rounded-t bg-accent"
                    style={{ height: `${(d.done / max) * 100}%`, minHeight: 6 }}
                  />
                )}
              </span>
              <span className="text-xs text-sub">{weekday}</span>
              <span
                className={`num text-base font-bold ${d.date === today() ? "text-accent underline decoration-2 underline-offset-4" : ""}`}
              >
                {Number(d.date.slice(8))}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-sm text-sub">
        この週の運動 <span className="num font-bold text-ink">{total}</span>
        {goal === null ? "分" : ` / ${goal}分`}
        {goal !== null && total >= goal && "（達成）"}
      </p>
    </section>
  );
};
