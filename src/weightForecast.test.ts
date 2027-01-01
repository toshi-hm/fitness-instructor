import { describe, expect, test } from "bun:test";

import { addDays } from "./api.ts";
import { formatApproxPeriod, type WeightDay, weightForecast } from "./weightForecast.ts";

const makeDays = (end: string, entries: [number, number | null][]): WeightDay[] =>
  entries.map(([offset, weight_kg]) => ({
    date: addDays(end, offset),
    health: weight_kg === null ? null : { weight_kg },
  }));

describe("weightForecast", () => {
  const end = "2026-02-01";

  test("目標なしは no_goal を返す", () => {
    const days = makeDays(end, [
      [-20, 70],
      [-15, 69.5],
      [-10, 69],
      [-5, 68.5],
      [-3, 68.3],
      [-1, 68.1],
      [0, 68],
    ]);
    expect(weightForecast(days, null, end)).toEqual({ status: "no_goal" });
  });

  test("記録が7日未満、または最初と最後の間が14日未満なら insufficient", () => {
    const tooFew = makeDays(end, [
      [-20, 70],
      [-16, 69.6],
      [-12, 69.2],
      [-8, 68.8],
      [-4, 68.4],
      [0, 68],
    ]);
    expect(weightForecast(tooFew, 65, end).status).toBe("insufficient");

    const tooShort = makeDays(end, [
      [-13, 70],
      [-11, 69.8],
      [-9, 69.6],
      [-7, 69.4],
      [-5, 69.2],
      [-3, 69],
      [0, 68.7],
    ]);
    expect(weightForecast(tooShort, 65, end).status).toBe("insufficient");
  });

  test("減量: 欠けた日があっても28日内の記録から時期と週ペースを出す", () => {
    // -27日: 72.7kg -> 0日: 70.0kg（-0.1kg/日 = -0.7kg/週）
    // 目標 67.0kg まであと 30日 -> 2026-03-03 -> 3月上旬ごろ
    const days = makeDays(end, [
      [-35, 80], // 28日より前は無視される
      [-27, 72.7],
      [-22, null],
      [-20, 72.0],
      [-15, 71.5],
      [-10, 71.0],
      [-6, 70.6],
      [-3, 70.3],
      [0, 70.0],
    ]);
    const result = weightForecast(days, 67.0, end);
    expect(result.status).toBe("forecast");
    if (result.status !== "forecast") return;
    expect(result.current).toBeCloseTo(70.0, 5);
    expect(result.weeklyRate).toBeCloseTo(-0.7, 5);
    expect(result.targetDate).toBe("2026-03-03");
    expect(result.periodLabel).toBe("3月上旬ごろ");
    expect(result.rapidLoss).toBe(false);
  });

  test("減量: 週に体重の1%を超える急な減量に rapidLoss を付ける", () => {
    // -20日: 73.0kg -> 0日: 70.0kg（-0.15kg/日 = -1.05kg/週 > 0.7kg/週）
    const days = makeDays(end, [
      [-20, 73.0],
      [-16, 72.4],
      [-12, 71.8],
      [-8, 71.2],
      [-5, 70.75],
      [-2, 70.3],
      [0, 70.0],
    ]);
    const result = weightForecast(days, 67.0, end);
    expect(result.status).toBe("forecast");
    if (result.status !== "forecast") return;
    expect(result.rapidLoss).toBe(true);
  });

  test("増量: 目標より低い位置から増えているときに時期を出す（rapidLoss は付かない）", () => {
    // -20日: 58.0kg -> 0日: 60.0kg（+0.1kg/日 = +0.7kg/週）
    // 目標 62.0kg まであと 20日 -> 2026-02-21 -> 2月下旬ごろ
    const days = makeDays(end, [
      [-20, 58.0],
      [-16, 58.4],
      [-12, 58.8],
      [-8, 59.2],
      [-5, 59.5],
      [-2, 59.8],
      [0, 60.0],
    ]);
    const result = weightForecast(days, 62.0, end);
    expect(result.status).toBe("forecast");
    if (result.status !== "forecast") return;
    expect(result.weeklyRate).toBeCloseTo(0.7, 5);
    expect(result.targetDate).toBe("2026-02-21");
    expect(result.periodLabel).toBe("2月下旬ごろ");
    expect(result.rapidLoss).toBe(false);
  });

  test("達成: 直線の今日の値が目標を過ぎていれば achieved", () => {
    // -20日: 66.0kg -> 0日: 64.0kg。目標 65.0kg を過ぎている
    const days = makeDays(end, [
      [-20, 66.0],
      [-16, 65.6],
      [-12, 65.2],
      [-8, 64.8],
      [-5, 64.5],
      [-2, 64.2],
      [0, 64.0],
    ]);
    expect(weightForecast(days, 65.0, end).status).toBe("achieved");
  });

  test("ほぼ横ばい: 週0.1kg未満なら flat", () => {
    // -21日: 70.21kg -> 0日: 70.0kg（-0.01kg/日 = -0.07kg/週）
    const days = makeDays(end, [
      [-21, 70.21],
      [-18, 70.18],
      [-15, 70.15],
      [-12, 70.12],
      [-9, 70.09],
      [-4, 70.04],
      [0, 70.0],
    ]);
    expect(weightForecast(days, 65.0, end).status).toBe("flat");
  });

  test("逆の傾き: 目標と逆向きに変化していれば opposite", () => {
    // -20日: 70.0kg -> 0日: 71.0kg（+0.35kg/週）なのに目標は 65.0kg
    const days = makeDays(end, [
      [-20, 70.0],
      [-16, 70.2],
      [-12, 70.4],
      [-8, 70.6],
      [-5, 70.75],
      [-2, 70.9],
      [0, 71.0],
    ]);
    expect(weightForecast(days, 65.0, end).status).toBe("opposite");
  });

  test("1年の境目: 365日以内は forecast、365日を超えると far", () => {
    // -20日: 71.0kg -> 0日: 70.0kg（-0.05kg/日 = -0.35kg/週）
    // 365日で -18.25kg -> 51.75kg までが365日ちょうど
    const days = makeDays(end, [
      [-20, 71.0],
      [-16, 70.8],
      [-12, 70.6],
      [-8, 70.4],
      [-5, 70.25],
      [-2, 70.1],
      [0, 70.0],
    ]);
    const within = weightForecast(days, 51.75, end);
    expect(within.status).toBe("forecast");
    if (within.status === "forecast") {
      expect(within.periodLabel).toBe("2027年2月上旬ごろ");
    }

    const beyond = weightForecast(days, 51.7, end);
    expect(beyond.status).toBe("far");

    // 丸めると365日になるが、丸める前は365.43日なので1年より先（far）
    const slightlyOver = [
      { date: "2026-01-04", health: { weight_kg: 70.6 } },
      { date: "2026-01-09", health: { weight_kg: 70.5 } },
      { date: "2026-01-15", health: { weight_kg: 70.3 } },
      { date: "2026-01-20", health: { weight_kg: 70.2 } },
      { date: "2026-01-24", health: { weight_kg: 70.1 } },
      { date: "2026-01-28", health: { weight_kg: 70.1 } },
      { date: "2026-01-31", health: { weight_kg: 70.0 } },
    ];
    expect(weightForecast(slightlyOver, 61.9, "2026-01-31").status).toBe("far");
  });

  test("formatApproxPeriod: 上旬・中旬・下旬と年またぎを分ける", () => {
    expect(formatApproxPeriod("2026-03-01", "2026-02-01")).toBe("3月上旬ごろ");
    expect(formatApproxPeriod("2026-03-10", "2026-02-01")).toBe("3月上旬ごろ");
    expect(formatApproxPeriod("2026-03-11", "2026-02-01")).toBe("3月中旬ごろ");
    expect(formatApproxPeriod("2026-03-20", "2026-02-01")).toBe("3月中旬ごろ");
    expect(formatApproxPeriod("2026-03-21", "2026-02-01")).toBe("3月下旬ごろ");
    expect(formatApproxPeriod("2027-01-05", "2026-02-01")).toBe("2027年1月上旬ごろ");
  });
});
