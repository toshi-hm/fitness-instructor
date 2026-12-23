/** 同じ動きをもとに、やさしい順に並べる。難しさを比べにくい種目は含めない */
export const LEVELS: readonly (readonly string[])[] = [
  ["膝つき腕立て伏せ", "腕立て伏せ", "ダイヤモンドプッシュアップ"],
  ["スクワット", "ジャンプスクワット"],
  ["ヒップリフト", "片足ヒップリフト"],
  ["クランチ", "バイシクルクランチ"],
  ["デッドバグ", "ホローホールド"],
  ["プランク", "プランクショルダータップ"],
  ["ウォーキング", "ランニング"],
];

export const exerciseLevel = (name: string) => {
  const levels = LEVELS.find((row) => row.includes(name));
  const index = levels?.indexOf(name) ?? -1;
  return { previous: levels?.[index - 1], next: levels?.[index + 1] };
};
