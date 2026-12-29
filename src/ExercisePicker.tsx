import type { Ref } from "react";

import type { Workout } from "../shared/schema.ts";
import { GROUPS, HOW_TO } from "./howto.ts";

const OTHER = "other";

export const ExercisePicker = ({
  history,
  onSelect,
  allowCustom = false,
  selectRef,
}: {
  history: Workout[];
  onSelect: (name: string) => void;
  allowCustom?: boolean;
  selectRef?: Ref<HTMLSelectElement>;
}) => {
  const used = [...new Set(history.flatMap((w) => w.exercises.map((e) => e.name)))];
  return (
    <select
      ref={selectRef}
      className="field"
      aria-label="種目を足す"
      value=""
      onChange={(e) => onSelect(e.target.value === OTHER ? "" : e.target.value)}
    >
      <option value="">＋ 種目を足す</option>
      {allowCustom && <option value={OTHER}>名前を自分で入力</option>}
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
  );
};
