import { useId } from "react";

import type { Muscle, MuscleLevel, MuscleLevels } from "./muscles.ts";

/** 左半身（x <= 50）の輪郭。右半身は反転して対称にする */
const HALF_BODY =
  "M50 8 C43 8 39 14 39 21 C39 27 42 32 45 34 L44 41 C41 42 35 43 30 45 C25 47 23 52 22 58 L19 88 L14 118 C12.5 125 13 131 15 133 C16.5 134 18.5 132 19.5 127 L23 114 L27 90 L31 65 C32 72 34 84 34 94 C34 100 32 106 31.5 114 C31 124 32 142 34.5 162 C35.5 170 34 182 34.5 194 L37.5 208 C35 212 34 216 37 217 C40 218 44 216 44 211 L43 196 C44.5 186 45 176 44 166 C45.5 152 47.5 138 49 125 L50 125";

const FULL_BODY = `${HALF_BODY} M50 8 C57 8 61 14 61 21 C61 27 58 32 55 34 L56 41 C59 42 65 43 70 45 C75 47 77 52 78 58 L81 88 L86 118 C87.5 125 87 131 85 133 C83.5 134 81.5 132 80.5 127 L77 114 L73 90 L69 65 C68 72 66 84 66 94 C66 100 68 106 68.5 114 C69 124 68 142 65.5 162 C64.5 170 66 182 65.5 194 L62.5 208 C65 212 66 216 63 217 C60 218 56 216 56 211 L57 196 C55.5 186 55 176 56 166 C54.5 152 52.5 138 51 125 L50 125`;

interface Region {
  muscle: Muscle;
  /** 左半身（x <= 50）の path。右半身は自動で反転する */
  d: string;
}

const FRONT_REGIONS: readonly Region[] = [
  { muscle: "neck", d: "M50 34 L45 34 L44 42 L50 44 Z" },
  { muscle: "shoulders", d: "M34 44 C28 45 24 49 23 56 L24 61 C28 60 32 56 34 50 Z" },
  { muscle: "chest", d: "M49 46 L35 47 C33 52 33 60 35 66 C40 69 46 69 49 66 Z" },
  { muscle: "armsFront", d: "M23 62 L29 63 L27 89 L19 88 Z" },
  { muscle: "forearms", d: "M19 89 L27 90 L22 114 L16 113 Z" },
  { muscle: "abs", d: "M49 69 L41 69 C40.5 82 41 96 42.5 107 L49 109 Z" },
  { muscle: "obliques", d: "M40 70 L34 68 C34 80 34 94 33 105 L41 106 C40 94 39.5 82 40 70 Z" },
  { muscle: "quads", d: "M33 116 C32 132 33 148 35.5 163 L43.5 163 C44.5 148 45 133 44 119 Z" },
  {
    muscle: "innerThighs",
    d: "M45 121 L49 125 C47.5 138 46 150 44.5 159 L43.5 159 C44 146 44.5 133 45 121 Z",
  },
  {
    muscle: "shins",
    d: "M36 172 L43 172 C44 182 43.5 194 42.5 204 L38 204 C36 194 35 182 36 172 Z",
  },
];

const BACK_REGIONS: readonly Region[] = [
  { muscle: "neck", d: "M50 34 L45 34 L44 42 L39 45 L50 48 Z" },
  { muscle: "shoulders", d: "M34 44 C28 45 24 49 23 56 L24 61 C28 60 32 56 34 50 Z" },
  { muscle: "upperBack", d: "M49 48 L36 47 C34 53 34 61 36 67 L49 69 Z" },
  { muscle: "lats", d: "M35 67 L44 70 L43 90 L35 88 C34 81 34 74 35 67 Z" },
  { muscle: "armsBack", d: "M23 62 L29 63 L27 90 L19 89 Z" },
  { muscle: "lowerBack", d: "M49 88 L35 89 C34 95 33.5 101 34 106 L49 107 Z" },
  { muscle: "glutes", d: "M49 107 L33 107 C31.5 114 31.5 123 33.5 129 C39 131 45 129 49 125 Z" },
  {
    muscle: "hamstrings",
    d: "M34 130 C33.5 142 34.5 153 36 164 L44 164 C45.5 152 46.5 140 47.5 129 Z",
  },
  {
    muscle: "calves",
    d: "M35.5 172 L43.5 172 C44.5 182 44 193 42.5 203 L37.5 203 C35.5 193 34.5 182 35.5 172 Z",
  },
];

const FILL: Record<MuscleLevel, string> = {
  0: "",
  1: "fill-accent/25",
  2: "fill-accent/55",
  3: "fill-accent",
};

const Figure = ({
  regions,
  levels,
  clipId,
  offsetX,
  onSelect,
}: {
  regions: readonly Region[];
  levels: MuscleLevels;
  clipId: string;
  offsetX: number;
  onSelect?: ((muscle: Muscle) => void) | undefined;
}) => {
  const active = regions
    .map((r) => ({ ...r, level: levels[r.muscle] ?? 0 }))
    .filter((r) => r.level > 0);
  return (
    <g transform={`translate(${offsetX} 0)`}>
      <defs>
        <clipPath id={clipId}>
          <path d={FULL_BODY} />
        </clipPath>
      </defs>
      <path d={FULL_BODY} className="fill-line/40" />
      <g clipPath={`url(#${clipId})`}>
        {active.map(({ muscle, d, level }) => (
          <g key={muscle} className={FILL[level]}>
            <path d={d} />
            <path d={d} transform="translate(100 0) scale(-1 1)" />
          </g>
        ))}
      </g>
      <path
        d={FULL_BODY}
        className="fill-none stroke-sub/60"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* 小さい部位も押せるよう、まわりまで受ける。部位の中を押したときは、その部位を優先する */}
      {onSelect &&
        (["stroke", "fill"] as const).map((hit) => (
          <g key={hit} className="cursor-pointer fill-none" strokeWidth="12" pointerEvents={hit}>
            {regions.map(({ muscle, d }) => (
              <g key={muscle} data-muscle={muscle} onClick={() => onSelect(muscle)}>
                <path d={d} />
                <path d={d} transform="translate(100 0) scale(-1 1)" />
              </g>
            ))}
          </g>
        ))}
    </g>
  );
};

/**
 * 前と後ろの体の図。部位ごとの濃さ（1〜3）で塗る。名前は呼び出し側で文字として出す。
 * onSelect を渡すと部位を押せる。読み上げとキーボードでは選べないので、名前のボタンも並べる
 */
export const BodyMap = ({
  levels,
  labels = false,
  className = "w-full",
  onSelect,
}: {
  levels: MuscleLevels;
  labels?: boolean;
  className?: string;
  onSelect?: (muscle: Muscle) => void;
}) => {
  const id = useId();
  return (
    <span className={`block ${className}`} aria-hidden="true">
      <svg viewBox="0 0 212 222" className="block h-auto w-full">
        <Figure
          regions={FRONT_REGIONS}
          levels={levels}
          clipId={`${id}-front`}
          offsetX={0}
          onSelect={onSelect}
        />
        <Figure
          regions={BACK_REGIONS}
          levels={levels}
          clipId={`${id}-back`}
          offsetX={112}
          onSelect={onSelect}
        />
      </svg>
      {labels && (
        <span className="grid grid-cols-2 text-center text-note">
          <span>前</span>
          <span>後ろ</span>
        </span>
      )}
    </span>
  );
};
