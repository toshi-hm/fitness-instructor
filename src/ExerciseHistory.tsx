import { useMemo, useState } from "react";

import { formatDate, useHistory } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { exerciseHistory } from "./exerciseHistory.ts";
import { describe } from "./exercises.ts";
import { Accordion } from "./ui.tsx";

const PAGE_SIZE = 10;

/** その種目を、いつ、どれだけ行ったか */
export const ExerciseHistory = ({ name }: { name: string }) => {
  const { data: history, error } = useHistory();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const rows = useMemo(() => exerciseHistory(history ?? [], name), [history, name]);
  const [latest] = rows;
  if (!latest) {
    if (error) return <ErrorText error={error} />;
    return (
      <p className="text-sm text-sub">
        {history ? "実施履歴はまだありません。" : "実施履歴を読み込み中"}
      </p>
    );
  }
  const remaining = rows.length - limit;
  return (
    <Accordion title={`実施履歴（${rows.length}件・前回 ${formatDate(latest.date)}）`}>
      <ul className="grid grid-cols-[auto_1fr] gap-x-4 divide-y divide-line">
        {rows.slice(0, limit).map(({ id, date, exercises }) => (
          <li key={id} className="col-span-2 grid grid-cols-subgrid py-2 text-sm">
            <time dateTime={date} className="text-sub">
              {formatDate(date)}
            </time>
            <div className="num min-w-0 font-bold wrap-anywhere">
              {exercises.map((e, i) => (
                <p key={i}>{describe(e) || "内容の記録なし"}</p>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {remaining > 0 && (
        <button type="button" className="btn w-full" onClick={() => setLimit(limit + PAGE_SIZE)}>
          もっと見る（残り{remaining}件）
        </button>
      )}
      <p className="pt-2 text-note text-sub">実施済みの直近300件の運動から表示します。</p>
    </Accordion>
  );
};
