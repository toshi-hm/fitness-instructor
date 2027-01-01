import { formatDate, today, useHistory } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { ICON } from "./icons.ts";
import { HISTORY_LIMIT, milestones } from "./milestones.ts";
import { Amount, Icon, Ring, Stat, Tile } from "./ui.tsx";

export const MilestoneTile = () => {
  const { data: history, error } = useHistory();
  const result = milestones(history ?? [], today());
  const status = error ? (
    <ErrorText error={error} />
  ) : !history ? (
    <span role="status" className="text-note text-sub">
      読み込み中
    </span>
  ) : null;

  return (
    <div className="col-span-full grid min-h-12">
      <Tile
        lazy
        title="運動の節目"
        icon={ICON.goal}
        summary={
          status ??
          (result.truncated ? (
            <span className="text-note text-sub">
              直近{HISTORY_LIMIT}件を超えているため、節目は表示していません
            </span>
          ) : (
            <span className="flex w-full items-center gap-4">
              <span className="w-20 shrink-0">
                <Ring ratio={result.featured ? result.featured.ratio : 1}>
                  <span className="num block text-sm leading-tight font-bold">
                    {result.featured ? result.featured.label : "達成"}
                  </span>
                </Ring>
              </span>
              <span className="grid min-w-0 flex-1 gap-2">
                {result.featured ? (
                  <span className="grid">
                    <span className="text-note text-sub">次の節目（{result.featured.title}）</span>
                    <span className="text-body font-bold">{result.featured.remainingText}</span>
                  </span>
                ) : (
                  <span className="text-body font-bold">すべての節目を達成</span>
                )}
                <span className="text-note text-sub">
                  {result.latest ? (
                    <Stat icon={ICON.best} label="いちばん新しい達成">
                      {result.latest.label}（{formatDate(result.latest.achievedDate)}）
                    </Stat>
                  ) : (
                    "まだ達成した節目はありません"
                  )}
                </span>
              </span>
            </span>
          ))
        }
      >
        {status ??
          (result.truncated ? (
            <p className="text-body text-sub">
              履歴の集計は直近{HISTORY_LIMIT}
              件までのため、古い記録が切れた状態では節目の達成日や合計を正確に出せません。
            </p>
          ) : (
            <>
              <div className="grid gap-4">
                {result.categories.map((category) => (
                  <section
                    key={category.kind}
                    className="grid gap-2 border-t border-line pt-4 first:border-t-0 first:pt-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-body font-bold">
                        <Stat icon={category.icon} label={category.title}>
                          {category.title}
                        </Stat>
                      </h3>
                      <span className="text-figure">
                        <Amount value={category.current} unit={category.unit} />
                      </span>
                    </div>
                    <p className="text-note text-sub">
                      {category.next
                        ? `次の節目 ${category.next.label} まで ${category.next.remainingText}`
                        : "すべての節目を達成"}
                    </p>
                    <ul className="divide-y divide-line">
                      {category.items.map((item) => (
                        <li
                          key={item.target}
                          className="flex items-center justify-between gap-2 py-2 text-sm"
                        >
                          <span className={item.achievedDate ? "font-semibold" : "text-sub"}>
                            {item.label}
                          </span>
                          {item.achievedDate ? (
                            <span className="with-icon text-note text-accent">
                              <Icon small path={ICON.check} />
                              <time dateTime={item.achievedDate}>
                                {formatDate(item.achievedDate)}
                              </time>
                            </span>
                          ) : (
                            <span className="text-note text-sub">未達成</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
              <p className="text-note text-sub">
                実施済みの直近{HISTORY_LIMIT}件から計算しています。
              </p>
            </>
          ))}
      </Tile>
    </div>
  );
};
