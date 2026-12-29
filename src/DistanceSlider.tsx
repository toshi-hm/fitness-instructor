import { Slider } from "./ui.tsx";

/** 距離を 0.5km ずつ選ぶ。細かい値と 20km を超える値は、数字の欄で入れる */
export const DistanceSlider = ({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
}) => (
  <Slider
    label="距離"
    text={value ? `${value}km` : "なし"}
    value={value ?? 0}
    min={0}
    max={Math.max(20, Math.ceil(value ?? 0))}
    step={0.5}
    onChange={(km) => onChange(km || null)}
  />
);
