import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { today, useAction } from "./api.ts";
import { BodyMap } from "./BodyMap.tsx";
import { STRETCH_NAMES } from "./cooldown.ts";
import { planFromHowTo } from "./dose.ts";
import { ErrorText } from "./ErrorText.tsx";
import {
  accentAt,
  advanceTime,
  animate,
  directionOf,
  draw,
  type FigureLine,
  figureLines,
  figureScale,
  isFigureTap,
  nextPoseIndex,
  rotate,
} from "./figure.ts";
import { findHowTo, GROUPS, HOW_TO, type HowTo, searchHowTo } from "./howto.ts";
import { ICON } from "./icons.ts";
import { exerciseLevel } from "./levels.ts";
import {
  type HowToFilter,
  type Muscle,
  MUSCLE_LABEL,
  MUSCLES,
  musclesFromTarget,
  worksMuscle,
} from "./muscles.ts";
import { useMotionOn } from "./prefs.ts";
import { toggleFavorite, useFavorites } from "./stored.ts";
import { showToast } from "./toast.ts";
import { Accordion, Icon, Modal, Segmented, Switch } from "./ui.tsx";

type Shape = ReturnType<typeof draw>;

/** 図を作る線。点も、長さ 0 の線として描く */
const linesOf = ({ head, body, near, back }: Shape, { weight, poses }: HowTo) => {
  const limbs = (parts: Shape["near"], color: string) => [
    ...parts.map((points) => ({ points, width: 5, color })),
    // ひざとひじ
    ...parts.flatMap(([, joint]) => (joint ? [{ points: [joint, joint], width: 9, color }] : [])),
  ];
  // 反対の手を別に動かす種目では、手前の手だけがおもりを持つ
  const arms = weight ? [...(poses[0]?.arm2 ? [] : back.slice(1)), ...near.slice(1)] : [];
  return [
    ...limbs(back, "stroke-sub"),
    { points: body, width: 5, color: "stroke-accent" },
    { points: [head, head], width: 12, color: "stroke-accent" },
    ...limbs(near, "stroke-accent"),
    ...arms.flatMap(([, , hand]) =>
      hand ? [{ points: [hand, hand], width: 8, color: "stroke-ink" }] : [],
    ),
  ];
};
const join = (points: [number, number][]) =>
  points.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");

/** 一覧は動いた先に、はじめの姿勢を薄く重ねる */
const Figure = memo(({ howTo }: { howTo: HowTo }) => {
  const [first, second] = howTo.poses.map((pose) => linesOf(draw(pose, howTo.front), howTo));
  if (!first) return null;
  const lines = (shape: typeof first) =>
    shape.map(({ points, width, color }, i) => (
      <polyline key={i} points={join(points)} strokeWidth={width} className={color} />
    ));
  return (
    <svg
      viewBox="0 0 120 100"
      className="block w-full fill-none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {howTo.floor !== false && <path d="M4 96H116" className="stroke-line" strokeWidth="2" />}
      {howTo.bench && (
        <path
          d={`M${howTo.bench[0]} ${howTo.bench[1]}h${howTo.bench[2]}`}
          className="stroke-line"
          strokeWidth="4"
        />
      )}
      {second && <g opacity="0.25">{lines(first)}</g>}
      {lines(second ?? first)}
    </svg>
  );
});

/** 回転と動きは SVG に直接反映する */
const RotatingFigure = memo(
  ({
    howTo,
    animated,
    compact = false,
  }: {
    howTo: HowTo;
    animated: boolean;
    compact?: boolean;
  }) => {
    const svg = useRef<SVGSVGElement>(null);
    // 閉じて開き直しても、アニメーションを切り替えても、向きを保つ
    const yaw = useRef(0);
    const facesViewer = howTo.front || howTo.face === "side";
    const hasMotion = howTo.poses.length > 1;
    const scroll = useRef<HTMLDivElement>(null);
    const prepared = useMemo(() => {
      const { frames, poses, seconds, at } = animate(howTo);
      const lines = frames.map((frame) => figureLines(frame, howTo));
      return { lines, poses, seconds, at, scale: figureScale(lines, howTo.floor === false) };
    }, [howTo]);
    const [paused, setPaused] = useState(false);
    const [slow, setSlow] = useState(false);
    const pausedRef = useRef(false);
    const slowRef = useRef(false);
    const stepRef = useRef(hasMotion ? 1 : 0);
    const controls = useRef<{ resume: () => void; paint: () => void } | null>(null);
    const togglePause = () => {
      if (!hasMotion) return;
      const next = !pausedRef.current;
      pausedRef.current = next;
      setPaused(next);
      controls.current?.resume();
    };
    const toggleSlow = () => {
      if (!hasMotion) return;
      const next = !slowRef.current;
      slowRef.current = next;
      setSlow(next);
    };
    const advancePose = () => {
      if (!hasMotion) return;
      stepRef.current = nextPoseIndex(stepRef.current, prepared.poses.length);
      controls.current?.paint();
    };
    useEffect(() => {
      const image = svg.current;
      const control = scroll.current;
      if (!image || !control) return;
      const { lines: frames, poses, seconds, at, scale } = prepared;
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      const ghost = document.createElementNS("http://www.w3.org/2000/svg", "g");
      ghost.setAttribute("opacity", "0.25");
      image.replaceChildren(ghost, group);
      let time = 0;
      let last = 0;
      let request = 0;
      let visible = false;
      let pointer: { x: number; y: number; left: number; dragging: boolean } | null = null;
      let tap: { id: number; x: number; y: number; left: number; moved: boolean } | null = null;
      let settle: ReturnType<typeof setTimeout> | undefined;
      const center = 360 * 100;
      const nodesOf = (parent: SVGGElement, lines: FigureLine[]) =>
        lines.map(({ width }) => {
          const node = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
          node.setAttribute("stroke-width", String(width));
          parent.append(node);
          return node;
        });
      const render = (parent: SVGGElement, nodes: SVGPolylineElement[], lines: FigureLine[]) => {
        const depths = lines.map((line, i) => {
          const points = line.points.map((point) =>
            rotate(point, yaw.current, howTo.floor === false),
          );
          const node = nodes[i]!;
          node.setAttribute(
            "points",
            join(points.map(([x, y]) => [60 + (x - 60) * scale, 50 + (y - 50) * scale])),
          );
          const depth = points.reduce((sum, p) => sum + p[2], 0) / points.length;
          const accent = accentAt(depth);
          node.setAttribute(
            "stroke",
            line.color === "accent"
              ? `color-mix(in oklab, var(--color-accent) ${accent}%, var(--color-sub))`
              : `var(--color-${line.color})`,
          );
          return { node, depth, floor: line.floor ?? false };
        });
        depths.sort((a, b) => Number(b.floor) - Number(a.floor) || b.depth - a.depth);
        for (const [i, { node }] of depths.entries()) {
          if (parent.childNodes[i] !== node)
            parent.insertBefore(node, parent.childNodes[i] ?? null);
        }
      };
      const nodes = nodesOf(group, frames[0]!);
      // 止めているときは、はじめの姿勢を薄く重ねて、どこから動くかを見せる
      const before =
        !animated && howTo.poses[1]
          ? figureLines(draw(howTo.poses[0]!, howTo.front), howTo).filter((l) => l.color !== "line")
          : [];
      const ghosts = nodesOf(ghost, before);
      const paint = () => {
        const shape = animated
          ? at(time / (seconds * 1000))
          : draw(poses[stepRef.current] ?? poses[0]!, howTo.front);
        render(ghost, ghosts, before);
        render(group, nodes, figureLines(shape, howTo));
      };
      const tick = (now: number) => {
        if (last) time = advanceTime(time, now - last, slowRef.current, pausedRef.current);
        last = now;
        paint();
        if (!pausedRef.current) request = requestAnimationFrame(tick);
      };
      const resume = () => {
        cancelAnimationFrame(request);
        last = 0;
        if (visible && animated && hasMotion && !pausedRef.current && !document.hidden)
          request = requestAnimationFrame(tick);
      };
      controls.current = { resume, paint };
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry?.isIntersecting ?? false;
        resume();
      });
      observer.observe(image);
      // 閉じた dialog の中では scrollLeft を変えられないので、幅が決まるたびに同じ向きの中央へ置く
      const sizer = new ResizeObserver(() => {
        if (!pointer) control.scrollLeft = center + yaw.current;
      });
      sizer.observe(control);
      document.addEventListener("visibilitychange", resume);
      const recenter = () => {
        // 慣性が止まってから、同じ向きの中央の周へ戻す
        if (!pointer) control.scrollLeft = center + ((control.scrollLeft - center) % 360);
      };
      const onScroll = () => {
        if (!control.clientWidth) return;
        if (tap && Math.abs(control.scrollLeft - tap.left) >= 2) tap.moved = true;
        yaw.current = (((control.scrollLeft - center) % 360) + 360) % 360;
        control.setAttribute("aria-valuenow", String(Math.round(yaw.current) % 360));
        control.setAttribute(
          "aria-valuetext",
          directionOf(yaw.current, facesViewer, howTo.floor === false),
        );
        paint();
        if (!("onscrollend" in window)) {
          clearTimeout(settle);
          settle = setTimeout(recenter, 200);
        }
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        const step = e.shiftKey ? 45 : 15;
        const delta = {
          ArrowLeft: -step,
          ArrowRight: step,
          Home: -yaw.current,
          End: 180 - yaw.current,
        }[e.key];
        if (delta === undefined) return;
        e.preventDefault();
        control.scrollLeft += delta;
      };
      const down = (e: PointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        tap = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          left: control.scrollLeft,
          moved: false,
        };
        if (e.pointerType !== "mouse") return;
        e.preventDefault();
        control.focus({ preventScroll: true });
        control.setPointerCapture(e.pointerId);
        pointer = { x: e.clientX, y: e.clientY, left: control.scrollLeft, dragging: false };
      };
      const move = (e: PointerEvent) => {
        if (
          tap &&
          e.pointerId === tap.id &&
          !isFigureTap(e.clientX - tap.x, e.clientY - tap.y, control.scrollLeft - tap.left)
        ) {
          tap.moved = true;
        }
        if (!pointer) return;
        if (!pointer.dragging) {
          const dist = Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y);
          if (dist <= 6) return;
          pointer.dragging = true;
          // 6px を超えた位置を起点にして、図が急に飛ばないようにする
          pointer.x = pointer.x + ((e.clientX - pointer.x) * 6) / dist;
          pointer.left = control.scrollLeft;
        }
        control.scrollLeft = pointer.left + pointer.x - e.clientX;
      };
      const up = (e: PointerEvent) => {
        const current = tap && e.pointerId === tap.id ? tap : null;
        if (current) tap = null;
        if (pointer) {
          pointer = null;
          recenter();
        }
        if (
          hasMotion &&
          current &&
          !current.moved &&
          isFigureTap(
            e.clientX - current.x,
            e.clientY - current.y,
            control.scrollLeft - current.left,
          )
        ) {
          if (animated) {
            pausedRef.current = !pausedRef.current;
            setPaused(pausedRef.current);
            resume();
          } else {
            stepRef.current = nextPoseIndex(stepRef.current, poses.length);
            paint();
          }
        }
      };
      const cancel = (e: PointerEvent) => {
        if (tap && e.pointerId === tap.id) tap = null;
        if (pointer) {
          pointer = null;
          recenter();
        }
      };
      control.addEventListener("scroll", onScroll);
      control.addEventListener("scrollend", recenter);
      control.addEventListener("keydown", onKey);
      control.addEventListener("pointerdown", down);
      control.addEventListener("pointermove", move);
      control.addEventListener("pointerup", up);
      control.addEventListener("pointercancel", cancel);
      paint();
      return () => {
        controls.current = null;
        observer.disconnect();
        sizer.disconnect();
        cancelAnimationFrame(request);
        clearTimeout(settle);
        document.removeEventListener("visibilitychange", resume);
        control.removeEventListener("scroll", onScroll);
        control.removeEventListener("scrollend", recenter);
        control.removeEventListener("keydown", onKey);
        control.removeEventListener("pointerdown", down);
        control.removeEventListener("pointermove", move);
        control.removeEventListener("pointerup", up);
        control.removeEventListener("pointercancel", cancel);
      };
    }, [howTo, animated, hasMotion, prepared, facesViewer]);
    const btnClass = (active: boolean) =>
      `grid size-11 shrink-0 place-items-center rounded-full border transition duration-300 ease-spring active:scale-95 ${
        active
          ? "border-accent bg-soft text-accent"
          : "border-line bg-panel/70 text-sub hover:bg-panel hover:text-ink"
      }`;
    return (
      <div className={`grid ${compact ? "gap-0" : "gap-2"}`} data-swipe="off">
        <div className="relative">
          <svg
            ref={svg}
            viewBox="0 0 120 100"
            className="pointer-events-none block w-full fill-none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          />
          <div
            ref={scroll}
            role="slider"
            tabIndex={0}
            aria-label={`${howTo.name}の図を回す`}
            aria-valuemin={0}
            aria-valuemax={359}
            aria-valuenow={0}
            aria-valuetext={directionOf(0, facesViewer, howTo.floor === false)}
            aria-orientation="horizontal"
            className="absolute inset-0 cursor-grab overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden active:cursor-grabbing"
          >
            <div className="h-full w-[72000px]" />
          </div>
        </div>
        {(!compact || hasMotion) && (
          <div
            className={`flex items-center justify-center gap-2 ${compact ? "flex-nowrap" : "flex-wrap"}`}
          >
            {!compact && (
              <span className="with-icon justify-center text-note text-sub" aria-hidden="true">
                <Icon small path={ICON.rotate} />
                360°
              </span>
            )}
            {hasMotion &&
              (animated ? (
                <>
                  <button
                    type="button"
                    className={btnClass(paused)}
                    aria-label={`${howTo.name}の図を止める`}
                    aria-pressed={paused}
                    onClick={togglePause}
                  >
                    <Icon small path={paused ? ICON.play : ICON.pause} />
                  </button>
                  <button
                    type="button"
                    className={btnClass(slow)}
                    aria-label={`${howTo.name}の図をゆっくり動かす`}
                    aria-pressed={slow}
                    onClick={toggleSlow}
                  >
                    <Icon small path={ICON.slow} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={btnClass(false)}
                  aria-label={`${howTo.name}の次の姿勢`}
                  onClick={advancePose}
                >
                  <Icon small path={ICON.skip} />
                </button>
              ))}
          </div>
        )}
      </div>
    );
  },
);

/** 運動モードで見せる図 */
export const MovingFigure = ({ howTo }: { howTo: HowTo }) => (
  <RotatingFigure key={howTo.name} howTo={howTo} animated={useMotionOn()} compact />
);

const Detail = ({
  name,
  active,
  onSelect,
  onPlan,
  planning = false,
  planError = null,
}: {
  name: string;
  active: boolean;
  onSelect: (name: string) => void;
  onPlan?: (howTo: HowTo) => void;
  planning?: boolean;
  planError?: Error | null;
}) => {
  const motion = useMotionOn();
  const favorites = useFavorites();
  const found = findHowTo(name);
  const { previous, next } = exerciseLevel(name);
  const video = (
    <a
      className="with-icon min-h-12 rounded-full text-sm font-semibold text-accent"
      href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} やり方`)}`}
      target="_blank"
      rel="noreferrer"
    >
      <Icon path={ICON.video} />
      動画を YouTube で探す
    </a>
  );
  if (!found) {
    return (
      <>
        <p className="text-body">この種目のやり方は、まだこのアプリに入っていません。</p>
        {video}
      </>
    );
  }
  const { howTo, exact } = found;
  const favorite = favorites.includes(howTo.name);
  return (
    <>
      {!exact && (
        <p className="text-body text-alert">
          同じ名前の種目がないため、近い「{howTo.name}」のやり方を表示しています。
        </p>
      )}
      <div className="relative">
        <div className="mx-auto w-full max-w-56">
          <RotatingFigure key={howTo.name} howTo={howTo} animated={active && motion} />
        </div>
        <button
          type="button"
          aria-label="お気に入り"
          aria-pressed={favorite}
          className={`absolute top-0 right-0 z-10 grid size-12 shrink-0 place-items-center rounded-full border transition duration-300 ease-spring active:scale-95 ${
            favorite
              ? "border-accent bg-soft text-accent [&_svg]:fill-current"
              : "border-line bg-panel/70 text-sub hover:bg-panel hover:text-ink"
          }`}
          onClick={() => toggleFavorite(howTo.name)}
        >
          <Icon path={ICON.star} />
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="with-icon justify-start text-sub">
          <Icon small path={ICON.person} />
          効く場所
        </dt>
        <dd className="flex items-center gap-4">
          <BodyMap levels={musclesFromTarget(howTo.target)} className="w-24 shrink-0" />
          <span>{howTo.target}</span>
        </dd>
        <dt className="with-icon justify-start text-sub">
          <Icon small path={ICON.repeat} />
          目安
        </dt>
        <dd className="num font-bold">{howTo.dose}</dd>
      </dl>
      <ol className="grid gap-4">
        {howTo.steps.map((step, i) => (
          <li key={i} className="flex gap-4 text-body">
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
      <section className="rounded-3xl bg-soft p-4">
        <h3 className="with-icon pb-2 font-bold">
          <Icon path={ICON.warning} />
          気をつけること
        </h3>
        <ul className="grid list-disc gap-2 pl-6 text-body">
          {howTo.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </section>
      {(previous || next) && (
        <div className="grid gap-2">
          {[
            { label: "きついとき", icon: ICON.down, target: previous },
            { label: "楽になったら", icon: ICON.up, target: next },
          ].map(({ label, icon, target }) =>
            target ? (
              <button
                key={label}
                type="button"
                className="btn with-icon justify-start text-left"
                onClick={(e) => {
                  onSelect(target);
                  e.currentTarget.closest("dialog")?.scrollTo({ top: 0, behavior: "instant" });
                }}
              >
                <Icon path={icon} />
                <span className="shrink-0 text-note font-normal text-sub">{label}</span>
                {target}
              </button>
            ) : null,
          )}
        </div>
      )}
      {onPlan && (
        <div className="grid gap-2">
          <button
            type="button"
            className="btn-primary with-icon"
            disabled={planning}
            onClick={() => onPlan(howTo)}
          >
            <Icon small path={ICON.add} />
            今日の予定に入れる
          </button>
          <ErrorText error={planError} />
        </div>
      )}
      {video}
      <p className="text-note text-sub">
        一般的なやり方です。痛みが出たら中止し、けがや持病がある場合は医師に相談してください。
      </p>
    </>
  );
};

/** 種目名。押すと、その場でやり方が開く */
export const ExerciseName = ({ name }: { name: string }) => {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(name);
  return (
    <>
      <button
        type="button"
        className="min-h-8 text-left font-semibold underline decoration-accent decoration-dotted decoration-2 underline-offset-4"
        aria-label={`${name}のやり方を見る`}
        onClick={() => {
          setSelected(name);
          setOpen(true);
        }}
      >
        {name}
      </button>
      <Modal title={selected} open={open} onClose={() => setOpen(false)}>
        {open && <Detail name={selected} active onSelect={setSelected} />}
      </Modal>
    </>
  );
};

/** 体の図と部位の名前。どちらで選んでも同じ。選んだ部位をもう一度押すと外れる */
const MusclePicker = ({
  muscle,
  onChange,
}: {
  muscle: Muscle | null;
  onChange: (muscle: Muscle | null) => void;
}) => {
  const toggle = (next: Muscle) => onChange(next === muscle ? null : next);
  return (
    <div className="grid items-center gap-4 md:grid-cols-[auto_1fr]">
      <BodyMap
        levels={Object.fromEntries(MUSCLES.map((m) => [m, m === muscle ? 3 : 1]))}
        labels
        className="mx-auto w-full max-w-72"
        onSelect={toggle}
      />
      <div role="group" aria-label="部位" className="grid grid-cols-3 gap-2 lg:grid-cols-6">
        {[null, ...MUSCLES].map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={m === muscle}
            className={`min-h-12 rounded-full border text-sm font-semibold transition duration-300 ease-spring active:scale-95 ${m === muscle ? "border-accent bg-accent text-on-accent" : "border-line bg-panel/70 hover:bg-panel"}`}
            onClick={() => (m ? toggle(m) : onChange(null))}
          >
            {m ? MUSCLE_LABEL[m] : "すべて"}
          </button>
        ))}
      </div>
    </div>
  );
};

/** filter は、ほかの画面から部位を選んで開いたときの、はじめの絞り込み */
export const HowToList = ({ filter }: { filter?: HowToFilter | undefined }) => {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string>(GROUPS.find((g) => g === filter) ?? GROUPS[0]);
  const [muscle, setMuscle] = useState(MUSCLES.find((m) => m === filter) ?? null);
  const search = useRef<HTMLDivElement>(null);
  const [noGear, setNoGear] = useState(true);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const favButton = useRef<HTMLButtonElement>(null);
  const favorites = useFavorites();
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const favoriteCount = useMemo(
    () => HOW_TO.filter((h) => favoriteSet.has(h.name)).length,
    [favoriteSet],
  );
  if (onlyFavorites && favoriteCount === 0) setOnlyFavorites(false);
  const [selected, setSelected] = useState("");
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);
  const add = useAction("addWorkout");
  const remove = useAction("deleteWorkout");
  const focusSearch = () => {
    const box = search.current;
    (box?.querySelector<HTMLElement>("input:checked") ?? box?.querySelector("input"))?.focus();
  };
  useEffect(() => {
    const closed = wasOpen.current && !open;
    wasOpen.current = open;
    if (!closed) return;
    const restore = () => {
      const active = document.activeElement;
      if (
        !active ||
        active === document.body ||
        !active.isConnected ||
        active.closest("dialog:not([open])")
      ) {
        if (favButton.current) favButton.current.focus();
        else focusSearch();
      }
    };
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [open]);
  const closeModal = () => setOpen(false);
  const select = (name: string) => {
    add.reset();
    setSelected(name);
  };
  const plan = (howTo: HowTo) => {
    add.mutate(
      { ...planFromHowTo(howTo), date: today(), status: "planned" },
      {
        onSuccess: ({ id }) => {
          closeModal();
          showToast("今日の予定に入れました", {
            label: "取り消す",
            run: () => remove.mutateAsync(id),
          });
        },
      },
    );
  };
  const activeFavorites = onlyFavorites && favoriteCount > 0;
  const word = query.normalize("NFKC").trim();
  const found =
    word !== ""
      ? searchHowTo(word)
      : muscle || activeFavorites
        ? HOW_TO
        : HOW_TO.filter((h) => h.group === group);
  const byMuscle = muscle ? found.filter((h) => worksMuscle(h.target, muscle)) : found;
  const matched = activeFavorites ? byMuscle.filter((h) => favoriteSet.has(h.name)) : byMuscle;
  // 力こぶのように器具の種目しかない部位は、0件にせず器具の種目を出す
  const onlyGear =
    muscle !== null && !activeFavorites && matched.length > 0 && matched.every((h) => h.gear);
  const shown = noGear && !onlyGear ? matched.filter((h) => !h.gear) : matched;
  // 有酸素とストレッチは1つのタブに多く並ぶので、見出しで分ける
  const stretches = shown.filter((h) => STRETCH_NAMES.has(h.name));
  const sections =
    word === "" && !muscle && !activeFavorites && stretches.length > 0
      ? [
          { title: "有酸素", items: shown.filter((h) => !STRETCH_NAMES.has(h.name)) },
          { title: "ストレッチ", items: stretches },
        ]
      : [{ title: "", items: shown }];
  const hiddenGearCount = noGear && !onlyGear ? matched.length - shown.length : 0;
  const hiddenByGear = shown.length === 0 && hiddenGearCount > 0;
  const partialHiddenByGear = activeFavorites && shown.length > 0 && hiddenGearCount > 0;
  const emptyReason =
    shown.length === 0 && !hiddenByGear
      ? activeFavorites
        ? muscle && word !== ""
          ? `${MUSCLE_LABEL[muscle]}に効く「${word}」のお気に入りは見つかりませんでした。`
          : word !== ""
            ? `「${word}」に合うお気に入りは見つかりませんでした。`
            : muscle
              ? `${MUSCLE_LABEL[muscle]}に効くお気に入りはまだありません。`
              : null
        : muscle
          ? `${MUSCLE_LABEL[muscle]}に効く「${word}」の種目は見つかりませんでした。`
          : null
      : null;
  return (
    <div className="flex grow flex-col gap-2 md:gap-4">
      <div ref={search} className="grid items-end gap-2 md:grid-cols-2 md:gap-4">
        <label className="grid gap-2 text-xs text-sub">
          <span className="with-icon justify-start">
            <Icon small path={ICON.search} />
            種目や部位でさがす
          </span>
          <input
            className="field text-ink"
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {muscle && (
          <div className="flex min-h-12 items-center justify-between gap-2">
            <h2 className="text-sm font-bold">
              {MUSCLE_LABEL[muscle]}に効く種目 <span className="num">{shown.length}</span>
            </h2>
            <button
              type="button"
              className="btn with-icon shrink-0"
              onClick={() => {
                flushSync(() => setMuscle(null));
                // 押したボタンは消えるので、代わりに出る部位の切り替えへ移す
                focusSearch();
              }}
            >
              <Icon small path={ICON.close} />
              部位を外す
            </button>
          </div>
        )}
        {word === "" && !muscle && !activeFavorites && (
          <Segmented
            legend="部位"
            hideLegend
            name="group"
            options={GROUPS.map((g) => ({ value: g, label: g }))}
            defaultValue={group}
            onChange={setGroup}
          />
        )}
      </div>
      <Accordion title="体の図で部位をえらぶ">
        <MusclePicker muscle={muscle} onChange={setMuscle} />
      </Accordion>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {favoriteCount > 0 && (
          <button
            ref={favButton}
            type="button"
            aria-pressed={activeFavorites}
            className={`with-icon min-h-12 rounded-full border px-4 text-sm font-semibold transition duration-300 ease-spring active:scale-95 ${
              activeFavorites
                ? "border-accent bg-soft text-accent [&_svg]:fill-current"
                : "border-line bg-panel/70 text-ink hover:bg-panel"
            }`}
            onClick={() => setOnlyFavorites((v) => !v)}
          >
            <Icon small path={ICON.star} />
            お気に入り <span className="num">{favoriteCount}</span>
          </button>
        )}
        <div className="min-w-0 flex-1">
          <Switch label="器具なしの種目だけ" checked={noGear} onChange={setNoGear} />
        </div>
      </div>
      <p role="status" className="sr-only">
        {shown.length}種目
      </p>
      {noGear && onlyGear && (
        <p className="text-body text-sub">
          器具なしの種目がないため、器具を使う種目を表示しています。
        </p>
      )}
      {emptyReason && <p className="text-body text-sub">{emptyReason}</p>}
      {sections.map(({ title, items }) => (
        <Fragment key={title}>
          {title && <h2 className="pt-2 text-sm font-bold">{title}</h2>}
          <ul className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-4">
            {items.map((h) => (
              <li key={h.name} className="grid">
                <button
                  type="button"
                  className="glass grid animate-appear content-start rounded-3xl p-2 text-center transition duration-300 ease-spring active:scale-95 md:p-4"
                  onClick={() => {
                    select(h.name);
                    setOpen(true);
                  }}
                >
                  <Figure howTo={h} />
                  <span className="text-xs leading-normal font-bold text-balance [line-break:strict] md:text-sm">
                    {h.name}
                  </span>
                  <span className="hidden text-xs text-sub md:block">{h.target}</span>
                </button>
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
      {hiddenByGear && (
        <p className="text-body text-sub">
          器具を使う種目が見つかりました。「器具なしの種目だけ」をオフにすると表示されます。
        </p>
      )}
      {partialHiddenByGear && (
        <p className="text-body text-sub">
          器具を使うお気に入りが{hiddenGearCount}
          件隠れています。「器具なしの種目だけ」をオフにすると表示されます。
        </p>
      )}
      {shown.length === 0 && word !== "" && (
        <a
          className="btn with-icon"
          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${word} やり方`)}`}
          target="_blank"
          rel="noreferrer"
        >
          <Icon path={ICON.video} />「{word}」の動画を YouTube で探す
        </a>
      )}
      <Modal title={selected} open={open} onClose={closeModal}>
        {selected && (
          <Detail
            name={selected}
            active={open}
            onSelect={select}
            onPlan={plan}
            planning={add.isPending}
            planError={add.error}
          />
        )}
      </Modal>
    </div>
  );
};
