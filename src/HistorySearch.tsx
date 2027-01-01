import { type ReactNode, useMemo, useRef, useState } from "react";

import type { Workout } from "../shared/schema.ts";
import { formatDate } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { describe } from "./exercises.ts";
import { indexWorkouts, searchIndexedWorkouts } from "./findWorkouts.ts";
import { ICON } from "./icons.ts";
import { Amount, Icon, Stat } from "./ui.tsx";

const PAGE_SIZE = 20;

export const HistorySearch = ({
  history,
  renderDate,
  onPlan,
  planning,
  planError,
}: {
  history: Workout[];
  renderDate: (date: string) => ReactNode;
  onPlan: (w: Workout, close: () => void) => void;
  planning: boolean;
  planError: Error | null;
}) => {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const sectionRef = useRef<HTMLElement>(null);

  const indexed = useMemo(() => indexWorkouts(history), [history]);
  const hasQuery = query.normalize("NFKC").trim() !== "";
  const results = hasQuery ? searchIndexedWorkouts(indexed, query) : [];
  const shown = results.slice(0, limit);
  const remaining = results.length - shown.length;

  return (
    <section ref={sectionRef} className="grid grid-cols-1 gap-2 border-t border-line pt-4">
      <label className="grid gap-2 text-xs text-sub">
        <span className="with-icon justify-start">
          <Icon small path={ICON.search} />
          題名・種目・メモでさがす
        </span>
        <input
          className="field text-ink"
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE_SIZE);
          }}
        />
      </label>
      <p className="text-note text-sub">実施済みの直近300件から探します。</p>
      <ErrorText error={planError} />
      {hasQuery && (
        <>
          <p role="status" className="text-note text-sub">
            {results.length > 0 ? `${results.length}件` : "見つかりませんでした"}
          </p>
          {shown.length > 0 && (
            <ul className="divide-y divide-line">
              {shown.map((w) => (
                <li key={w.id} className="grid grid-cols-1 gap-2 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-note text-sub">{renderDate(w.date)}</div>
                      <p className="truncate text-body font-bold">{w.title}</p>
                    </div>
                    <button
                      type="button"
                      className="btn with-icon shrink-0"
                      aria-label={`${formatDate(w.date)} ${w.title}を今日の予定へ`}
                      disabled={planning}
                      onClick={() =>
                        onPlan(w, () => sectionRef.current?.closest("dialog")?.close())
                      }
                    >
                      <Icon small path={ICON.add} />
                      今日の予定へ
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 text-note text-sub">
                    <Stat icon={ICON.time} label="時間">
                      <Amount value={w.minutes} unit="分" />
                    </Stat>
                    {w.kcal !== null && (
                      <Stat icon={ICON.burn} label="消費">
                        <span className="text-unit">約</span>
                        <Amount value={w.kcal} unit="kcal" />
                      </Stat>
                    )}
                  </div>
                  {w.exercises.length > 0 && (
                    <p className="line-clamp-2 text-note text-sub">
                      {w.exercises.map((e) => `${e.name} ${describe(e)}`.trim()).join("、")}
                    </p>
                  )}
                  {w.note && <p className="line-clamp-2 text-note text-sub">{w.note}</p>}
                </li>
              ))}
            </ul>
          )}
          {remaining > 0 && (
            <button type="button" className="btn" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
              もっと見る（残り{remaining}件）
            </button>
          )}
        </>
      )}
    </section>
  );
};
