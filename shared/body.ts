/** 体重計で測る、体重以外の項目。key は health の列名（migrations/0003_body.sql） */
export const BODY_FIELDS = [
  { key: "body_fat_pct", label: "体脂肪率", unit: "%", min: 1, max: 75, step: 0.1 },
  { key: "lean_mass_kg", label: "除脂肪体重", unit: "kg", min: 5, max: 300, step: 0.01 },
  { key: "muscle_kg", label: "筋肉量", unit: "kg", min: 5, max: 200, step: 0.01 },
  { key: "skeletal_muscle_kg", label: "骨格筋量", unit: "kg", min: 5, max: 150, step: 0.01 },
  { key: "visceral_fat", label: "内臓脂肪", unit: "", min: 0.5, max: 60, step: 0.5 },
  { key: "subcutaneous_fat_pct", label: "皮下脂肪", unit: "%", min: 1, max: 75, step: 0.1 },
  { key: "water_pct", label: "水分量", unit: "%", min: 10, max: 90, step: 0.1 },
  { key: "protein_pct", label: "たんぱく質", unit: "%", min: 1, max: 50, step: 0.1 },
  { key: "bone_kg", label: "骨量", unit: "kg", min: 0.5, max: 10, step: 0.01 },
  { key: "bmr_kcal", label: "基礎代謝量", unit: "kcal", min: 300, max: 5000, step: 1 },
  { key: "bmi", label: "BMI", unit: "", min: 8, max: 80, step: 0.1 },
  { key: "body_age", label: "体内年齢", unit: "歳", min: 1, max: 120, step: 1 },
  { key: "heart_rate", label: "心拍数", unit: "bpm", min: 20, max: 250, step: 1 },
] as const;

export type BodyKey = (typeof BODY_FIELDS)[number]["key"];
