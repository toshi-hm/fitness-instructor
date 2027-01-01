import { Fragment, memo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { today, useAction } from "./api.ts";
import { BodyMap } from "./BodyMap.tsx";
import { STRETCH_NAMES } from "./cooldown.ts";
import { planFromHowTo } from "./dose.ts";
import { ErrorText } from "./ErrorText.tsx";
import { animate, draw } from "./figure.ts";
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

/** animated なら動かす。止まっているときは、動いた先に、はじめの姿勢を薄く重ねる */
const Figure = memo(({ howTo, animated }: { howTo: HowTo; animated: boolean }) => {
  const [first, second] = howTo.poses.map((pose) => linesOf(draw(pose, howTo.front), howTo));
  if (!first) return null;
  const moving = animated && second !== undefined;
  const { frames, seconds } = moving ? animate(howTo) : { frames: [], seconds: 0 };
  const steps = frames.map((frame) => linesOf(frame, howTo).map((l) => join(l.points)));
  const lines = (shape: typeof first) =>
    shape.map(({ points, width, color }, i) => (
      <polyline key={i} points={join(points)} strokeWidth={width} className={color}>
        {moving && (
          <animate
            attributeName="points"
            values={[...steps, ...steps.slice(0, 1)].map((step) => step[i]).join(";")}
            dur={`${seconds}s`}
            repeatCount="indefinite"
          />
        )}
      </polyline>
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
      {!moving && second && <g opacity="0.25">{lines(first)}</g>}
      {lines(moving ? first : (second ?? first))}
    </svg>
  );
});

/** 運動モードで見せる図 */
export const MovingFigure = ({ howTo }: { howTo: HowTo }) => (
  <Figure howTo={howTo} animated={useMotionOn()} />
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
  return (
    <>
      {!exact && (
        <p className="text-body text-alert">
          同じ名前の種目がないため、近い「{howTo.name}」のやり方を表示しています。
        </p>
      )}
      <div className="mx-auto w-full max-w-48">
        <Figure howTo={howTo} animated={active && motion} />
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
  const [selected, setSelected] = useState("");
  const [open, setOpen] = useState(false);
  const add = useAction("addWorkout");
  const remove = useAction("deleteWorkout");
  const select = (name: string) => {
    add.reset();
    setSelected(name);
  };
  const plan = (howTo: HowTo) => {
    add.mutate(
      { ...planFromHowTo(howTo), date: today(), status: "planned" },
      {
        onSuccess: ({ id }) => {
          setOpen(false);
          showToast("今日の予定に入れました", {
            label: "取り消す",
            run: () => remove.mutateAsync(id),
          });
        },
      },
    );
  };
  const word = query.normalize("NFKC").trim();
  const found =
    word !== "" ? searchHowTo(word) : muscle ? HOW_TO : HOW_TO.filter((h) => h.group === group);
  const matched = muscle ? found.filter((h) => worksMuscle(h.target, muscle)) : found;
  // 力こぶのように器具の種目しかない部位は、0件にせず器具の種目を出す
  const onlyGear = muscle !== null && matched.length > 0 && matched.every((h) => h.gear);
  const shown = noGear && !onlyGear ? matched.filter((h) => !h.gear) : matched;
  // 有酸素とストレッチは1つのタブに多く並ぶので、見出しで分ける
  const stretches = shown.filter((h) => STRETCH_NAMES.has(h.name));
  const sections =
    word === "" && !muscle && stretches.length > 0
      ? [
          { title: "有酸素", items: shown.filter((h) => !STRETCH_NAMES.has(h.name)) },
          { title: "ストレッチ", items: stretches },
        ]
      : [{ title: "", items: shown }];
  const hiddenByGear = word !== "" && shown.length === 0 && matched.length > 0;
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
                const box = search.current;
                (
                  box?.querySelector<HTMLElement>("input:checked") ?? box?.querySelector("input")
                )?.focus();
              }}
            >
              <Icon small path={ICON.close} />
              部位を外す
            </button>
          </div>
        )}
        {word === "" && !muscle && (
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
      <Switch label="器具なしの種目だけ" checked={noGear} onChange={setNoGear} />
      <p role="status" className="sr-only">
        {shown.length}種目
      </p>
      {noGear && onlyGear && (
        <p className="text-body text-sub">
          器具なしの種目がないため、器具を使う種目を表示しています。
        </p>
      )}
      {muscle && shown.length === 0 && (
        <p className="text-body text-sub">
          {MUSCLE_LABEL[muscle]}に効く「{word}」の種目は見つかりませんでした。
        </p>
      )}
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
                  <Figure howTo={h} animated={false} />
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
      {shown.length === 0 && (
        <a
          className="btn with-icon"
          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${word} やり方`)}`}
          target="_blank"
          rel="noreferrer"
        >
          <Icon path={ICON.video} />「{word}」の動画を YouTube で探す
        </a>
      )}
      <Modal title={selected} open={open} onClose={() => setOpen(false)}>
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
