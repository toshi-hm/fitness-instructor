import { formatDate, today, useRecentDays } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { ICON } from "./icons.ts";
import { Accordion, Amount, Icon, Tile } from "./ui.tsx";
import { weekCompare, weekDifference } from "./weekCompare.ts";

const TREND = { up: "増加", down: "減少", same: "変化なし" } as const;

/** 先週からの差。向きは矢印で、読み上げには言葉で渡す */
const Difference = ({
  value,
  digits,
  unit,
}: {
  value: number | null;
  digits: number;
  unit: string;
}) => {
  const diff = weekDifference(value, digits);
  if (!diff) return <span className="num">—</span>;
  return (
    <span className="with-icon justify-end">
      <span className="text-accent">
        <Icon small path={ICON[diff.trend]} />
      </span>
      <Amount value={diff.text} unit={unit} />
      <span className="sr-only">{TREND[diff.trend]}</span>
    </span>
  );
};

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
    <div className="@container grid min-h-12">
      <Tile
        lazy
        title="先週との比較"
        icon={ICON.records}
        summary={
          status ?? (
            <span className="grid w-full grid-cols-3 @max-[16rem]:grid-cols-2 narrow:grid-cols-1 gap-x-2 gap-y-4">
              {result.rows.map((r) => (
                <span key={r.label} className="grid content-start justify-items-start text-lg">
                  <span className="text-note text-sub">{r.label}</span>
                  <Difference value={r.difference} digits={r.digits} unit={r.unit} />
                </span>
              ))}
              <span className="col-span-full text-note text-sub">月曜から同じ曜日まで</span>
            </span>
          )
        }
      >
        {status ?? (
          <>
            <p className="text-body text-sub">
              今週: {formatDate(result.start)}〜{formatDate(result.end)}
              <br />
              先週: {formatDate(result.previousStart)}〜{formatDate(result.previousEnd)}
            </p>
            <div
              // 読み上げ用の文字（sr-only）も、この中でスクロールさせる
              className="relative overflow-x-auto"
              data-swipe="off"
              // 文字が大きいときだけ横に長くなる。キーボードでもスクロールできるようにする
              tabIndex={0}
              role="region"
              aria-label="先週との比較の表"
            >
              <table className="w-full text-right text-sm narrow:whitespace-nowrap narrow:[&_td]:pl-4">
                <thead>
                  <tr className="text-xs text-sub">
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
                        <span className="with-icon justify-start">
                          <span className="text-sub">
                            <Icon small path={r.icon} />
                          </span>
                          {r.label}
                        </span>
                      </th>
                      <td className="num">{value(r.current, r.digits, r.unit)}</td>
                      <td className="num">{value(r.previous, r.digits, r.unit)}</td>
                      <td>
                        <Difference value={r.difference} digits={r.digits} unit={r.unit} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Accordion title="比べ方">
              <p className="text-body text-sub">
                どちらの週も、月曜から同じ曜日までを比べます。
                運動は完了したものだけ。平均は記録のある日だけで計算します。
                どちらかの週に記録がなければ、差は「—」です。
                今日の歩数は途中のため、歩数だけは両週とも前日までで比べます。月曜は比較できる日がなく「—」です。
              </p>
            </Accordion>
          </>
        )}
      </Tile>
    </div>
  );
};
