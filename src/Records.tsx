import { addDays, formatDate, today, useDays } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";

export const Records = () => {
  const to = today();
  const { data, error, isPending } = useDays(addDays(to, -29), to);
  const days = data?.days.toReversed() ?? [];
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-bold">直近 30 日</h1>
      <ErrorText error={error} />
      {isPending && <p role="status">読み込み中…</p>}
      {data?.housekeeper === "error" && (
        <p role="alert" className="text-sm text-alert">
          献立を取得できなかったため、「食べた」は表示できません。
        </p>
      )}
      {data && (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm whitespace-nowrap tabular-nums">
            <thead className="text-xs text-sub">
              <tr>
                {["日付", "体重", "睡眠", "体調", "歩数", "食べた", "動いた"].map((label) => (
                  <th key={label} scope="col" className="px-1 py-2 font-semibold first:text-left">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {days.map((d) => (
                <tr key={d.date}>
                  <th scope="row" className="px-1 py-2 text-left font-semibold">
                    {formatDate(d.date)}
                  </th>
                  <td className="px-1">{d.health?.weight_kg?.toFixed(1) ?? "—"}</td>
                  <td className="px-1">{d.health?.sleep_hours ?? "—"}</td>
                  <td className="px-1">{d.health?.condition ?? "—"}</td>
                  <td className="px-1">{d.health?.steps?.toLocaleString() ?? "—"}</td>
                  <td className="px-1">
                    {d.meals.some((m) => m.portion > 0 && m.kcal !== null)
                      ? `${d.intake_kcal.toLocaleString()}${d.unestimated_meals > 0 ? "+" : ""}`
                      : "—"}
                  </td>
                  <td className="px-1">{d.burned_kcal.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-sub">
            単位は kg・時間・kcal。「+」は、kcal が未推定の食事が他にある日です。
          </p>
        </div>
      )}
    </div>
  );
};
