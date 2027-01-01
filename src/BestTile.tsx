import type { ReactNode } from "react";

import { today, useHistory } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { type BestMetric, bestValue, formatDuration } from "./exercises.ts";
import { ICON } from "./icons.ts";
import { personalBests } from "./personalBest.ts";
import { Amount, Stat, Tile } from "./ui.tsx";

const METRICS = {
  distance: { icon: ICON.steps, label: "距離", unit: "km" },
  weight_kg: { icon: ICON.exercise, label: "重量", unit: "kg" },
  reps: { icon: ICON.repeat, label: "回数", unit: "回" },
  minutes: { icon: ICON.time, label: "時間", unit: "" },
} satisfies Record<BestMetric, { icon: string; label: string; unit: string }>;

const BestAmount = ({ row }: { row: ReturnType<typeof personalBests>[number] }) => {
  const { icon, label, unit } = METRICS[row.metric];
  const value = bestValue(row.exercise, row.metric);
  return (
    <Stat icon={icon} label={label}>
      <Amount value={row.metric === "minutes" ? formatDuration(value) : value} unit={unit} />
      {row.metric === "weight_kg" && row.exercise.reps && (
        <span className="ml-2 text-note">
          <Amount value={row.exercise.reps} unit="回" />
        </span>
      )}
    </Stat>
  );
};

export const BestTile = ({ renderDate }: { renderDate: (date: string) => ReactNode }) => {
  const { data: history, error } = useHistory();
  const rows = personalBests(history ?? [], today());
  const recent = rows.filter((r) => r.updated).slice(0, 3);
  const status = error ? (
    <ErrorText error={error} />
  ) : !history ? (
    <span className="text-note text-sub">読み込み中</span>
  ) : null;
  return (
    <div className="col-span-full grid min-h-12 md:col-span-1 lg:col-span-2">
      <Tile
        lazy
        title="自己ベスト"
        icon={ICON.best}
        summary={
          status ?? (
            <span className="grid w-full gap-2">
              {recent.map((row) => (
                <span key={row.name} className="flex items-center justify-between gap-4">
                  <span className="truncate text-note text-sub">{row.name}</span>
                  <span className="shrink-0 text-figure">
                    <BestAmount row={row} />
                  </span>
                </span>
              ))}
              <span className="text-note text-sub">
                {rows.length === 0
                  ? "記録なし"
                  : recent.length
                    ? "直近30日に更新"
                    : "直近30日の更新なし"}
              </span>
            </span>
          )
        }
      >
        <p className="text-note text-sub">
          実施済みの直近300件から集計。同じ値は最初の日を表示します。
        </p>
        <p className="text-note text-sub">
          休憩を指定した種目は除きます。日付を押すと、その日を開きます。
        </p>
        {status ??
          (rows.length === 0 ? (
            <p className="text-body text-sub">
              種目の重量・回数・時間・距離を記録すると、ここに並びます。
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((row) => (
                <li key={row.name} className="grid gap-2 py-4">
                  <span className="text-body font-bold">{row.name}</span>
                  <span className="text-figure">
                    <BestAmount row={row} />
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-2 text-note">
                    {renderDate(row.date)}
                    {row.updated && <span className="text-accent">直近30日に更新</span>}
                  </span>
                </li>
              ))}
            </ul>
          ))}
      </Tile>
    </div>
  );
};
