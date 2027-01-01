import { useState } from "react";

import type { Exercise } from "../shared/schema.ts";
import { useHistory } from "./api.ts";
import { distanceOf, usesDistance, withDistance } from "./distance.ts";
import { DistanceSlider } from "./DistanceSlider.tsx";
import { ExercisePicker } from "./ExercisePicker.tsx";
import { holdSeconds, lastTime, unitOf } from "./exercises.ts";
import { ICON } from "./icons.ts";
import { Icon } from "./ui.tsx";

/** 「した運動を記録」で、1回押すだけで選べる種目 */
const QUICK = [
  "ランニング",
  "ウォーキング",
  "サイクリング",
  "腕立て伏せ",
  "スクワット",
  "プランク",
];

/** スライダーと数字の欄のどちらでも変えられる距離。フォームでは ex_distance で読む */
const DistanceField = ({ initial }: { initial: number | null }) => {
  const [text, setText] = useState(String(initial ?? ""));
  return (
    <>
      <div className="col-span-3 text-sub">
        <DistanceSlider value={Number(text) || null} onChange={(km) => setText(String(km ?? ""))} />
      </div>
      <label className="grid gap-2 text-note text-sub">
        距離 km
        <input
          className="field px-2 text-center text-ink"
          name="ex_distance"
          type="number"
          inputMode="decimal"
          min="0"
          max="500"
          step="any"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
    </>
  );
};

/** その種目の数え方に合う欄だけを出す。値が入っている欄は、数え方が違っても残す */
const fieldsOf = (e: Exercise, record: boolean) => {
  const unit = unitOf(e);
  const timed = unit === "seconds";
  return [
    {
      name: "ex_seconds",
      label: "秒数",
      max: 36_000,
      value: timed && e.minutes ? holdSeconds(e.minutes) : null,
      show: timed,
    },
    {
      name: "ex_reps",
      label: "回数",
      max: 1000,
      value: e.reps,
      show: unit === "reps" || unit === null,
    },
    {
      name: "ex_sets",
      label: timed && !e.reps ? "回数（セット）" : "セット",
      max: 50,
      value: e.sets,
      show: unit !== "distance",
    },
    {
      name: "ex_weight",
      label: "重量 kg",
      max: 500,
      // 記録済みの細かい値（2.25kg など）も、そのまま保存できるようにする
      step: "any",
      value: e.weight_kg,
      show: unit === "reps" || unit === null,
    },
    {
      name: "ex_minutes",
      label: "分",
      max: 600,
      step: "any",
      value: timed ? null : e.minutes,
      // 記録のときは、走った時間を「かかった時間」の欄で聞く
      show: unit === null || (unit === "distance" && !record),
    },
  ];
};

/** 押したボタンは消えるので、足した種目へフォーカスを移す */
const focusRow = (row: HTMLFieldSetElement | null) => row?.focus();

const Row = ({
  exercise,
  label,
  record,
  first,
  last,
  onMove,
  onRemove,
}: {
  exercise: Exercise;
  label: string;
  record: boolean;
  first: boolean;
  last: boolean;
  /** 渡すと、上下に動かすボタンを出す */
  onMove?: (by: -1 | 1, name: string) => void;
  onRemove: () => void;
}) => {
  // 名前を自分で入力した種目も、名前から数え方を決める
  const [typed, setTyped] = useState("");
  const current = exercise.name ? exercise : { ...exercise, name: typed };
  return (
    <fieldset
      ref={record ? focusRow : undefined}
      tabIndex={-1}
      className="grid gap-2 border-t border-line pt-4 outline-none"
    >
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap items-end justify-end gap-2">
        <label className="grid min-w-0 grow basis-40 gap-2 text-note text-sub">
          種目名
          <input
            className="field text-ink"
            name="ex_name"
            required
            maxLength={100}
            defaultValue={exercise.name}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        <div className="flex gap-2">
          {onMove &&
            ([-1, 1] as const).map((by) => (
              <button
                key={by}
                type="button"
                className="btn-icon aria-disabled:opacity-50"
                // disabled にすると、端まで動かしたときにフォーカスが外れる
                aria-disabled={by < 0 ? first : last}
                aria-label={`${current.name || label}を${by < 0 ? "上" : "下"}へ動かす`}
                onClick={() => onMove(by, current.name || label)}
              >
                <Icon path={by < 0 ? ICON.up : ICON.down} />
              </button>
            ))}
          <button
            type="button"
            className="btn-icon"
            aria-label={`${exercise.name || label}を外す`}
            onClick={onRemove}
          >
            <Icon path={ICON.remove} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {usesDistance(current) ? (
          <DistanceField initial={distanceOf(exercise.note)} />
        ) : (
          <input type="hidden" name="ex_distance" value="" />
        )}
        {fieldsOf(current, record).map((f) =>
          f.show || f.value ? (
            <label key={f.name} className="grid gap-2 text-note text-sub">
              {f.label}
              <input
                className="field px-2 text-center text-ink"
                name={f.name}
                type="number"
                inputMode={f.step ? "decimal" : "numeric"}
                min="0"
                max={f.max}
                step={f.step ?? 1}
                defaultValue={f.value ?? ""}
              />
            </label>
          ) : (
            <input key={f.name} type="hidden" name={f.name} value="" />
          ),
        )}
      </div>
      <input type="hidden" name="ex_note" value={exercise.note ?? ""} />
      {withDistance(exercise.note, null) && <p className="text-note text-sub">{exercise.note}</p>}
    </fieldset>
  );
};

/** 種目ごとの回数などの入力欄。値は readExercises でフォームから読む */
export const ExerciseRows = ({
  initial = [],
  record = false,
  sortable = false,
}: {
  initial?: Exercise[];
  /** 「した運動を記録」で使う。よくする種目のボタンを出す */
  record?: boolean;
  /** 種目の順番を変えられるようにする */
  sortable?: boolean;
}) => {
  const { data: history = [] } = useHistory();
  const [rows, setRows] = useState(() => initial.map((exercise, id) => ({ id, exercise })));
  const [moved, setMoved] = useState("");
  const move = (from: number, by: -1 | 1, name: string) => {
    const to = from + by;
    if (to < 0 || to >= rows.length) return;
    setRows(rows.toSpliced(from, 1).toSpliced(to, 0, ...rows.slice(from, from + 1)));
    setMoved(`${name}を${to + 1}番目にしました`);
  };
  const add = (name: string) => {
    // 前回走った時間は引き継がない。「かかった時間」と食い違うため
    const last = record && usesDistance({ name }) ? undefined : lastTime(history, name)?.exercise;
    setRows([
      ...rows,
      { id: Math.max(-1, ...rows.map((r) => r.id)) + 1, exercise: { ...last, name, note: null } },
    ]);
  };
  return (
    <div className="grid gap-4">
      {record && rows.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {QUICK.map((name) => (
            <button key={name} type="button" className="btn" onClick={() => add(name)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {rows.map(({ id, exercise }, i) => (
        <Row
          key={id}
          exercise={exercise}
          label={`種目 ${i + 1}`}
          record={record}
          first={i === 0}
          last={i === rows.length - 1}
          onMove={sortable && rows.length > 1 ? (by, name) => move(i, by, name) : undefined}
          onRemove={() => setRows(rows.filter((r) => r.id !== id))}
        />
      ))}
      {sortable && (
        <p role="status" className="sr-only">
          {moved}
        </p>
      )}
      {rows.length < 30 && <ExercisePicker history={history} allowCustom onSelect={add} />}
    </div>
  );
};
