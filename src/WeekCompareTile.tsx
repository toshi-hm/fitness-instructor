import { formatDate, today, useRecentDays } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { Tile } from "./ui.tsx";
import { weekCompare, weekDifference } from "./weekCompare.ts";

export const WeekCompareTile = () => {
  const { days, error } = useRecentDays(14);
  const result = weekCompare(days ?? [], today());
  const status = error ? (
    <ErrorText error={error} />
  ) : !days ? (
    <span role="status" className="text-sm text-sub">
      読み込み中
    </span>
  ) : null;
  const value = (n: number | null, digits: number, unit: string) =>
    n === null ? "—" : `${n.toLocaleString("ja-JP", { maximumFractionDigits: digits })}${unit}`;
  return (
    <div className="col-span-2 grid min-h-12 lg:col-span-1">
      <Tile
        lazy
        title="先週との比較"
        summary={
          status ?? (
            <span className="grid w-full gap-2 text-xs">
              {result.rows.map((r) => (
                <span key={r.label} className="flex flex-wrap justify-between gap-x-2">
                  <span>{r.label}</span>
                  <span className="num">{weekDifference(r.difference, r.digits, r.unit)}</span>
                </span>
              ))}
              <span className="text-sub">月曜から同じ曜日まで</span>
              <span className="text-sub">歩数は両週とも前日まで（月曜は比較なし）</span>
            </span>
          )
        }
      >
        {status ?? (
          <>
            <p className="text-sm text-sub">
              今週: {formatDate(result.start)}〜{formatDate(result.end)}
              <br />
              先週: {formatDate(result.previousStart)}〜{formatDate(result.previousEnd)}
            </p>
            <table className="w-full text-right text-xs">
              <thead>
                <tr>
                  <th scope="col" className="py-2 text-left">
                    項目
                  </th>
                  <th scope="col">今週</th>
                  <th scope="col">先週</th>
                  <th scope="col">差</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.label} className="border-t border-line">
                    <th scope="row" className="py-2 text-left font-normal">
                      {r.label}
                    </th>
                    <td className="num">{value(r.current, r.digits, r.unit)}</td>
                    <td className="num">{value(r.previous, r.digits, r.unit)}</td>
                    <td className="num">{weekDifference(r.difference, r.digits, r.unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-sub">
              運動は完了したものだけ。平均は記録のある日だけで計算します。
              どちらかの週に記録がなければ、差は「—」です。
            </p>
            <p className="text-xs text-sub">
              今日の歩数は途中のため、歩数だけは両週とも前日までで比べます。月曜は比較できる日がなく「—」です。
            </p>
          </>
        )}
      </Tile>
    </div>
  );
};
