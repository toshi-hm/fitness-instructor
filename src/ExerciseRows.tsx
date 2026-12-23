import { useState } from "react";

import type { Exercise } from "../shared/schema.ts";
import { useHistory } from "./api.ts";
import { lastTime } from "./exercises.ts";
import { GROUPS, HOW_TO } from "./howto.ts";

const OTHER = "other";
const NUMBERS = [
  { name: "ex_reps", key: "reps", label: "回数", max: 1000, step: 1 },
  { name: "ex_sets", key: "sets", label: "セット", max: 50, step: 1 },
  { name: "ex_weight", key: "weight_kg", label: "重量 kg", max: 500, step: "any" },
  { name: "ex_minutes", key: "minutes", label: "分", max: 600, step: "any" },
] as const;

/** 種目ごとの回数などの入力欄。値は readExercises でフォームから読む */
export const ExerciseRows = ({ initial = [] }: { initial?: Exercise[] }) => {
  const { data: history = [] } = useHistory();
  const [rows, setRows] = useState(() => initial.map((exercise, id) => ({ id, exercise })));
  const used = [...new Set(history.flatMap((w) => w.exercises.map((e) => e.name)))];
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
            {NUMBERS.map((n) => (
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
            ))}
          </div>
          <input type="hidden" name="ex_note" value={exercise.note ?? ""} />
          {exercise.note && <p className="text-xs text-sub">{exercise.note}</p>}
        </fieldset>
      ))}
      {rows.length < 30 && (
        <select
          className="field"
          aria-label="種目を足す"
          value=""
          onChange={(e) => {
            const { value } = e.target;
            const name = value === OTHER ? "" : value;
            // 前回の内容を入れておき、違うところだけ直せるようにする
            add({ ...lastTime(history, name)?.exercise, name, note: null });
          }}
        >
          <option value="">＋ 種目を足す</option>
          <option value={OTHER}>名前を自分で入力</option>
          {used.length > 0 && (
            <optgroup label="前にした種目">
              {used.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </optgroup>
          )}
          {GROUPS.map((group) => (
            <optgroup key={group} label={group}>
              {HOW_TO.filter((h) => h.group === group && !used.includes(h.name))
                .toSorted((a, b) => Number(Boolean(a.gear)) - Number(Boolean(b.gear)))
                .map((h) => (
                  <option key={h.name}>{h.name}</option>
                ))}
            </optgroup>
          ))}
        </select>
      )}
    </div>
  );
};
