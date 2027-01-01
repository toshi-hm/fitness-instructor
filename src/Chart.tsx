import { type PointerEvent, useState } from "react";

import { useSeen } from "./useSeen.ts";

export interface Point {
  /** 読み上げと表示に使う時点の名前（「12/23(水)」など） */
  label: string;
  value: number | null;
}

const PAD = 6;

/**
 * 1 系列のグラフ。なぞると、その時点の値が見出しに出る。
 * mini は、一覧に並べるための小さな絵と最新の値だけ。
 * trend を渡すと、折れ線は trend になり、value は点だけになる。
 */
export const Chart = ({
  title,
  unit,
  points,
  kind,
  trend,
  goal = null,
  note,
  mini = false,
  headline,
  empty = "記録なし",
}: {
  title: string;
  unit: string;
  points: Point[];
  kind: "line" | "bar";
  trend?: (number | null)[];
  goal?: number | null;
  note?: string | undefined;
  mini?: boolean;
  /** mini で、最新の値の代わりに出す期間のまとめ */
  headline?: { value: number | null; label: string } | undefined;
  /** mini で、記録が 1 つも無いときの案内 */
  empty?: string;
}) => {
  const [W, H] = mini ? [240, 96] : [340, 120];
  const [picked, setPicked] = useState<number | null>(null);
  const [plot, seen] = useSeen<HTMLDivElement>();
  const known = points.flatMap((p) => p.value ?? []);
  if (known.length === 0) {
    return (
      <p className={`${mini ? "text-xs" : "text-sm"} text-sub`}>
        {mini ? empty : "この期間の記録はまだありません。"}
      </p>
    );
  }

  // 期間を短くした直後は、選んでいた位置が範囲の外になる
  const last = points.findLastIndex((p) => p.value !== null);
  const index = picked !== null && picked < points.length ? picked : last;
  const top = Math.max(...known);
  const bottom = kind === "bar" ? 0 : Math.min(...known);
  const margin = kind === "bar" ? 0 : Math.max((top - bottom) * 0.15, 0.5);
  const low = bottom - margin;
  const high = kind === "bar" ? Math.max(top, goal ?? 0, 1) : top + margin;
  const slot = W / points.length;
  const x = (i: number) => slot * (i + 0.5);
  const y = (v: number) => PAD + (1 - (v - low) / (high - low)) * (H - PAD);
  const line = (trend ?? points.map((p) => p.value))
    .flatMap((v, i) => (v === null ? [] : `${x(i)},${y(v)}`))
    .join(" ");
  const showGoal = goal !== null && goal >= low && goal <= high;
  const bar = Math.min(24, Math.max(1.5, slot - 2));
  const current = points[index];

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * points.length);
    setPicked(Math.min(points.length - 1, Math.max(0, i)));
  };
  const text = (v: number | null | undefined) =>
    v === null || v === undefined ? "記録なし" : `${v.toLocaleString()}${unit}`;

  const svg = (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={`block w-full ${seen ? "" : "invisible"}`}
      aria-hidden="true"
    >
      <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className="stroke-line" />
      {!mini && (
        <line x1={x(index)} x2={x(index)} y1="0" y2={H} className="stroke-sub" opacity="0.5" />
      )}
      {kind === "bar" &&
        points.map(
          (p, i) =>
            p.value !== null &&
            p.value > 0 && (
              <rect
                key={i}
                x={x(i) - bar / 2}
                y={y(p.value)}
                width={bar}
                // 下の角丸は枠の外に出して、土台に付いて見せる
                height={H - y(p.value) + 4}
                rx={Math.min(4, bar / 2)}
                className={`origin-bottom fill-accent transform-fill ${seen ? "animate-grow" : ""}`}
                style={{ animationDelay: `${(i / points.length) * 400}ms` }}
                opacity={i === index ? 1 : 0.65}
              />
            ),
        )}
      {kind === "line" && (
        <>
          <polyline
            points={line}
            pathLength="1"
            strokeDasharray="1"
            className={`fill-none stroke-accent ${seen ? "animate-draw" : ""}`}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {points.map(
            (p, i) =>
              p.value !== null && (
                <circle
                  key={i}
                  cx={x(i)}
                  cy={y(p.value)}
                  r={i === index ? 5 : points.length > 31 ? 1.5 : 2.5}
                  className={`stroke-panel ${i === index ? "fill-accent" : "fill-sub"}`}
                  strokeWidth={i === index ? 2 : 0}
                />
              ),
          )}
        </>
      )}
      {showGoal && (
        <line
          x1="0"
          x2={W}
          y1={y(goal)}
          y2={y(goal)}
          className="stroke-ink"
          strokeDasharray="4 4"
        />
      )}
    </svg>
  );
  if (mini) {
    return (
      <>
        <span className="num w-full text-xl leading-[1.2] font-bold">
          <span className="whitespace-nowrap">
            {(headline ?? current)?.value?.toLocaleString() ?? "—"}
            <span className="pl-2 text-xs font-normal text-sub">{unit}・</span>
          </span>
          <wbr />
          <span className="text-xs font-normal whitespace-nowrap text-sub">
            {(headline ?? current)?.label}
          </span>
        </span>
        <div ref={plot} className="mt-auto w-full md:max-lg:*:max-h-28 short:h-8 short:*:h-full">
          {svg}
        </div>
      </>
    );
  }

  return (
    <section className="grid content-start gap-2">
      <header className="flex items-end justify-between gap-4">
        <p className="text-xs text-sub">{note}</p>
        <p className="text-right">
          <span className="num block text-2xl leading-tight font-bold">{text(current?.value)}</span>
          <span className="text-xs text-sub">{current?.label}</span>
        </p>
      </header>
      <div
        ref={plot}
        data-swipe="off"
        className="relative touch-pan-y rounded has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
        onPointerDown={pick}
        onPointerMove={pick}
      >
        {svg}
        {/* キーボードと読み上げでも、同じ値をたどれるようにする */}
        <input
          type="range"
          className="sr-only"
          aria-label={`${title}の日付`}
          aria-valuetext={`${current?.label} ${text(current?.value)}`}
          min={0}
          max={points.length - 1}
          value={index}
          onChange={(e) => setPicked(Number(e.target.value))}
        />
      </div>
      <p className="flex justify-between text-xs text-sub">
        <span>{points[0]?.label}</span>
        {goal !== null && (
          <span>
            {showGoal ? "破線は目標 " : "目標 "}
            {text(goal)}
          </span>
        )}
        <span>{points.at(-1)?.label}</span>
      </p>
    </section>
  );
};
