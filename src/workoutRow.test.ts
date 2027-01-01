import { expect, test } from "bun:test";

// UI モジュールのブラウザー設定を他のテストへ残さないよう別プロセスで実際の行を描画する。
const renderWorkoutRow = (mode: "denied" | "empty" | "saved") => {
  const fixture = `
    import { createElement } from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
    const mode = ${JSON.stringify(mode)};
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem(key) {
        if (mode === "denied") throw new DOMException("denied", "SecurityError");
        return mode === "saved" && key === "session:fixture" ? "{}" : null;
      } },
    });
    Object.defineProperty(globalThis, "matchMedia", {
      configurable: true, value: () => ({ matches: false, addEventListener() {} }),
    });
    Object.defineProperty(globalThis, "document", {
      configurable: true, value: { documentElement: { dataset: {}, style: { setProperty() {} } } },
    });
    const { WorkoutRow } = await import("./src/Workouts.tsx");
    const workout = {
      id: "fixture", date: "2026-01-01", title: "テストの運動", start_time: null,
      minutes: 20, kcal: 100, exercises: [{ name: "スクワット", sets: 2, reps: 10 }],
      reason: null, status: "planned", effort: null, note: null, on_calendar: false,
    };
    console.log(renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() },
      createElement(WorkoutRow, { workout, only: true }))));
  `;
  const result = Bun.spawnSync([process.execPath, "-e", fixture], {
    cwd: import.meta.dir + "/..",
  });
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  return result.stdout.toString();
};

test("運動の一覧: 端末の保存が拒否されても運動を始められる", () => {
  expect(renderWorkoutRow("denied")).toContain(">はじめる</span></button>");
});

test("運動の一覧: 保存された途中経過がある運動は再開を案内する", () => {
  expect(renderWorkoutRow("empty")).toContain(">はじめる</span></button>");
  expect(renderWorkoutRow("saved")).toContain(">再開する</span></button>");
});
