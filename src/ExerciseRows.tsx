import { useState } from "react";

import type { Exercise } from "../shared/schema.ts";
import { useHistory } from "./api.ts";
import { distanceOf, usesDistance, withDistance } from "./distance.ts";
import { DistanceSlider } from "./DistanceSlider.tsx";
import { ExercisePicker } from "./ExercisePicker.tsx";
import { lastTime } from "./exercises.ts";

const NUMBERS = [
  { name: "ex_reps", key: "reps", label: "回数", max: 1000, step: 1 },
  { name: "ex_sets", key: "sets", label: "セット", max: 50, step: 1 },
  { name: "ex_weight", key: "weight_kg", label: "重量 kg", max: 500, step: "any" },
  { name: "ex_minutes", key: "minutes", label: "分", max: 600, step: "any" },
] as const;

/** スライダーと数字の欄のどちらでも変えられる距離。フォームでは ex_distance で読む */
const DistanceField = ({ initial }: { initial: number | null }) => {
  const [text, setText] = useState(String(initial ?? ""));
  return (
    <>
      <div className="col-span-4 text-sub">
        <DistanceSlider value={Number(text) || null} onChange={(km) => setText(String(km ?? ""))} />
      </div>
      <label className="grid gap-2 text-xs text-sub">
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

/** 種目ごとの回数などの入力欄。値は readExercises でフォームから読む */
export const ExerciseRows = ({ initial = [] }: { initial?: Exercise[] }) => {
  const { data: history = [] } = useHistory();
  const [rows, setRows] = useState(() => initial.map((exercise, id) => ({ id, exercise })));
  const add = (exercise: Exercise) =>
    setRows([...rows, { id: Math.max(-1, ...rows.map((r) => r.id)) + 1, exercise }]);
  return (
    <div className="grid gap-4">
      {rows.map(({ id, exercise }, i) => (
        <fieldset key={id} className="grid gap-2 border-t border-line pt-4">
          <legend className="sr-only">種目 {i + 1}</legend>
          <div className="flex items-end gap-2">
            <label className="grid grow gap-2 text-xs text-sub">
              種目名
              <input
                className="field text-ink"
                name="ex_name"
                required
                maxLength={100}
                defaultValue={exercise.name}
              />
            </label>
            <button
              type="button"
              className="btn shrink-0"
              aria-label={`${exercise.name || `種目 ${i + 1}`}を外す`}
              onClick={() => setRows(rows.filter((r) => r.id !== id))}
            >
              外す
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {usesDistance(exercise) ? (
              <DistanceField initial={distanceOf(exercise.note)} />
            ) : (
              <input type="hidden" name="ex_distance" value="" />
            )}
            {NUMBERS.map((n) =>
              // 走る・歩く種目に重量は要らない。重りを付けた記録だけは残す
              n.key === "weight_kg" && !exercise.weight_kg && usesDistance(exercise) ? (
                <input key={n.name} type="hidden" name={n.name} value="" />
              ) : (
                <label key={n.name} className="grid gap-2 text-xs text-sub">
                  {n.label}
                  <input
                    className="field px-2 text-center text-ink"
                    name={n.name}
                    type="number"
                    inputMode={n.step === 1 ? "numeric" : "decimal"}
                    min="0"
                    max={n.max}
                    // 記録済みの細かい値（2.25kg など）も、そのまま保存できるようにする
                    step={n.step}
                    defaultValue={exercise[n.key] ?? ""}
                  />
                </label>
              ),
            )}
          </div>
          <input type="hidden" name="ex_note" value={exercise.note ?? ""} />
          {withDistance(exercise.note, null) && <p className="text-xs text-sub">{exercise.note}</p>}
        </fieldset>
      ))}
      {rows.length < 30 && (
        <ExercisePicker
          history={history}
          allowCustom
          onSelect={(name) => add({ ...lastTime(history, name)?.exercise, name, note: null })}
        />
      )}
    </div>
  );
};
