import { useState } from "react";

import { draw, type Pose } from "./figure.ts";
import { findHowTo, GROUPS, HOW_TO, type HowTo } from "./howto.ts";
import { useMotionOn } from "./prefs.ts";
import { Icon, Modal } from "./ui.tsx";

const isPose = (pose: Pose | undefined): pose is Pose => pose !== undefined;
const join = (points: [number, number][]) =>
  points.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");

/** animated なら、はじめの姿勢と動いた先を行き来する。止まっているときは、はじめの姿勢を薄く重ねる */
const Figure = ({ howTo, animated }: { howTo: HowTo; animated: boolean }) => {
  const shapes = howTo.poses.filter(isPose).map(draw);
  const last = shapes.at(-1);
  if (!last) return null;
  const moving = animated && shapes.length > 1;
  const motion = (attributeName: string, values: string[]) =>
    moving && (
      <animate
        attributeName={attributeName}
        // 両端で少し止める
        values={[values[0], values[0], values[1], values[1], values[0]].join(";")}
        keyTimes="0;0.12;0.45;0.6;1"
        calcMode="spline"
        keySplines="0 0 1 1;0.4 0 0.2 1;0 0 1 1;0.4 0 0.2 1"
        dur="3.2s"
        repeatCount="indefinite"
      />
    );
  const body = (shape: typeof last, live: boolean) => (
    <>
      {(["back", "front"] as const).map((side) => (
        <g key={side} className={side === "back" ? "stroke-sub" : "stroke-accent"}>
          {shape[side].map((points, i) => (
            <polyline key={i} points={join(points)}>
              {live &&
                motion(
                  "points",
                  shapes.map((s) => join(s[side][i] ?? [])),
                )}
            </polyline>
          ))}
        </g>
      ))}
      <circle cx={shape.head[0]} cy={shape.head[1]} r="6" className="fill-accent stroke-none">
        {live &&
          motion(
            "cx",
            shapes.map((s) => String(s.head[0])),
          )}
        {live &&
          motion(
            "cy",
            shapes.map((s) => String(s.head[1])),
          )}
      </circle>
      {howTo.weight && (
        <circle cx={shape.hand[0]} cy={shape.hand[1]} r="4" className="fill-ink stroke-none">
          {live &&
            motion(
              "cx",
              shapes.map((s) => String(s.hand[0])),
            )}
          {live &&
            motion(
              "cy",
              shapes.map((s) => String(s.hand[1])),
            )}
        </circle>
      )}
    </>
  );
  return (
    <svg
      viewBox="0 0 120 100"
      className="block w-full fill-none"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 96H116" className="stroke-line" strokeWidth="2" />
      {howTo.bench && (
        <path
          d={`M${howTo.bench[0]} ${howTo.bench[1]}h${howTo.bench[2]}`}
          className="stroke-line"
          strokeWidth="4"
        />
      )}
      {!moving && shapes.length > 1 && shapes[0] && <g opacity="0.25">{body(shapes[0], false)}</g>}
      {body(moving && shapes[0] ? shapes[0] : last, moving)}
    </svg>
  );
};

const Detail = ({ name, active }: { name: string; active: boolean }) => {
  const motion = useMotionOn();
  const found = findHowTo(name);
  const video = (
    <a
      className="btn grid place-items-center text-center"
      href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} やり方`)}`}
      target="_blank"
      rel="noreferrer"
    >
      動画を YouTube で探す
    </a>
  );
  if (!found) {
    return (
      <>
        <p className="text-sm">この種目のやり方は、まだこのアプリに入っていません。</p>
        {video}
      </>
    );
  }
  const { howTo, exact } = found;
  return (
    <>
      {!exact && (
        <p className="text-sm text-alert">
          同じ名前の種目がないため、近い「{howTo.name}」のやり方を表示しています。
        </p>
      )}
      <div className="mx-auto w-full max-w-xs">
        <Figure howTo={howTo} animated={active && motion} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-sub">効く場所</dt>
        <dd>{howTo.target}</dd>
        <dt className="text-sub">目安</dt>
        <dd>{howTo.dose}</dd>
      </dl>
      <ol className="grid gap-4">
        {howTo.steps.map((step, i) => (
          <li key={i} className="flex gap-4 text-sm">
            <span
              aria-hidden="true"
              className="num grid size-8 shrink-0 place-items-center rounded-full bg-soft font-bold"
            >
              {i + 1}
            </span>
            <span className="self-center">{step}</span>
          </li>
        ))}
      </ol>
      <section className="rounded-3xl bg-soft p-4 text-sm">
        <h3 className="font-bold">気をつけること</h3>
        <ul className="list-disc pl-6">
          {howTo.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </section>
      {video}
      <p className="text-xs text-sub">
        一般的なやり方です。痛みが出たら中止し、けがや持病がある場合は医師に相談してください。
      </p>
    </>
  );
};

/** 種目名。押すと、その場でやり方が開く */
export const ExerciseName = ({ name }: { name: string }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="min-h-8 text-left font-semibold underline decoration-accent decoration-dotted decoration-2 underline-offset-4"
        aria-label={`${name}のやり方を見る`}
        onClick={() => setOpen(true)}
      >
        {name}
      </button>
      <Modal title={name} open={open} onClose={() => setOpen(false)}>
        {open && <Detail name={name} active />}
      </Modal>
    </>
  );
};

export const HowToList = () => {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [selected, setSelected] = useState("");
  const [open, setOpen] = useState(false);
  const word = query.normalize("NFKC").trim();
  const shown = HOW_TO.filter(
    (h) =>
      (group === "" || h.group === group) &&
      [h.name, h.target, ...(h.aliases ?? [])].some((text) => text.includes(word)),
  );
  return (
    <div className="grid gap-4">
      <div className="grid gap-2 md:grid-cols-2">
        <input
          className="field"
          type="search"
          aria-label="種目をさがす"
          placeholder="種目や部位でさがす"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="field"
          aria-label="部位でしぼる"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
        >
          <option value="">すべての部位</option>
          {GROUPS.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </div>
      <p role="status" className="text-sm text-sub">
        {shown.length}種目
      </p>
      {GROUPS.filter((g) => shown.some((h) => h.group === g)).map((g) => (
        <section key={g} className="grid gap-4">
          <h2 className="font-bold">{g}</h2>
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
            {shown
              .filter((h) => h.group === g)
              .map((h) => (
                <li key={h.name} className="grid">
                  <button
                    type="button"
                    className="panel grid animate-appear content-start gap-2 text-left transition duration-300 ease-spring active:scale-95"
                    onClick={() => {
                      setSelected(h.name);
                      setOpen(true);
                    }}
                  >
                    <Figure howTo={h} animated={false} />
                    <span className="text-sm font-bold">{h.name}</span>
                    <span className="text-xs text-sub">{h.target}</span>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
      {shown.length === 0 && (
        <a
          className="btn flex items-center justify-center gap-2"
          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${word} やり方`)}`}
          target="_blank"
          rel="noreferrer"
        >
          「{word}」の動画を YouTube で探す
          <Icon path="M9 6l6 6-6 6" />
        </a>
      )}
      <Modal title={selected} open={open} onClose={() => setOpen(false)}>
        {selected && <Detail name={selected} active={open} />}
      </Modal>
    </div>
  );
};
