import { useEffect, useRef, useState } from "react";

import type { Workout } from "../shared/schema.ts";
import { addDays, formatDate, today, useAction, useDays } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { ICON } from "./icons.ts";
import { showToast } from "./toast.ts";
import { Accordion, Amount, Icon, Stat } from "./ui.tsx";
import { assignWeek, pendingWeek, saveWeek } from "./weekPlan.ts";

export const WeekPlan = ({
  history,
  busy,
  onBusy,
  onClose,
}: {
  history: Workout[] | undefined;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) => {
  const [start] = useState(today);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const days = useDays(start);
  const add = useAction("addWorkout");
  const remove = useAction("deleteWorkout");
  const [selected, setSelected] = useState(() => [start, addDays(start, 2), addDays(start, 4)]);
  const [saved, setSaved] = useState<{ date: string; id: string }[]>([]);
  const [submitted, setSubmitted] = useState<ReturnType<typeof assignWeek> | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const workouts = days.data?.days.flatMap((d) => d.workouts) ?? [];
  const occupied = new Set(workouts.filter((w) => w.status !== "skipped").map((w) => w.date));
  const savedDates = new Set(saved.map((s) => s.date));
  const ready =
    days.data && !days.isPlaceholderData && !days.isFetching && !days.isError && !needsRefresh;
  const plan =
    submitted ??
    assignWeek(
      selected.filter((date) => !occupied.has(date)),
      history,
    );
  const remaining = pendingWeek(plan, workouts).filter((p) => !savedDates.has(p.date));
  const reload = async () => {
    setNeedsRefresh(true);
    await days.refetch({ throwOnError: true });
    setNeedsRefresh(false);
  };
  const undo = (inserted: typeof saved) =>
    inserted.length === 0
      ? undefined
      : {
          label: "取り消す",
          run: async () => {
            const results = await Promise.allSettled(
              inserted.map(({ id }) => remove.mutateAsync(id)),
            );
            if (results.some((r) => r.status === "rejected"))
              throw new Error("予定を取り消せませんでした");
          },
        };
  const submit = async () => {
    if (sending.current || busy || !ready || remaining.length === 0) return;
    sending.current = true;
    onBusy(true);
    setError(null);
    // 途中から再開するときも、確認したメニューのまま登録する。
    setSubmitted(plan);
    const inserted = [...saved];
    try {
      await saveWeek(
        remaining,
        add.mutateAsync,
        (entry) => {
          inserted.push(entry);
          setSaved([...inserted]);
        },
        reload,
      );
      if (mounted.current) onClose();
      showToast(
        error ? "予定を確認し、残りを登録しました" : `${inserted.length}日分を予定に入れました`,
        undo(inserted),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error("予定を保存できませんでした"));
      if (!mounted.current) {
        showToast(
          `${inserted.length}日分の保存を確認しました。途中で止まったため予定を確認してください`,
          undo(inserted),
        );
      }
    } finally {
      sending.current = false;
      onBusy(false);
    }
  };

  return (
    <Accordion title="1週間分をまとめて入れる">
      <div className="grid gap-2">
        <p className="text-note text-sub">運動する日を選んでください。</p>
        {!history && (
          <p className="text-note text-sub">履歴が読めるまでは、メニューの並び順で選びます。</p>
        )}
        {!ready && !days.isError && (
          <p role="status" className="text-sm">
            予定を確認中です
          </p>
        )}
        {dates.map((date) => {
          const added = savedDates.has(date);
          const blocked = occupied.has(date) && !added;
          const menu = plan.find((p) => p.date === date)?.menu;
          return (
            <label
              key={date}
              className={`flex min-h-12 items-center gap-4 rounded-2xl px-4 py-2 text-sm ${blocked ? "" : "bg-soft"}`}
            >
              <input
                type="checkbox"
                className="size-6 shrink-0 accent-accent"
                checked={!blocked && selected.includes(date)}
                disabled={!ready || busy || blocked || submitted !== null}
                onChange={(e) =>
                  setSelected(
                    e.target.checked ? [...selected, date] : selected.filter((d) => d !== date),
                  )
                }
              />
              <span className="grid min-w-0 flex-1">
                <span className="font-bold">{formatDate(date)}</span>
                <span className="truncate text-note text-sub">
                  {added
                    ? "登録済み"
                    : blocked
                      ? "運動があるため選べません"
                      : (menu?.title ?? "休む日")}
                </span>
              </span>
              {added ? (
                <span className="text-accent">
                  <Icon path={ICON.check} />
                </span>
              ) : blocked ? (
                <span className="text-sub">
                  <Icon path={ICON.exercise} />
                </span>
              ) : menu ? (
                <Stat icon={ICON.time} label="時間">
                  <Amount value={menu.minutes} unit="分" />
                </Stat>
              ) : (
                <span className="text-sub">
                  <Icon path={ICON.sleep} />
                </span>
              )}
            </label>
          );
        })}
        {(saved.length > 0 || error) && (
          <p role="status" className="text-sm">
            {saved.length}日分の登録を確認しました。
            {error
              ? "応答が届かなかった日も、保存されていることがあります。"
              : "登録済みの日はもう一度入れません。"}
          </p>
        )}
        <ErrorText error={error ?? days.error} />
        {(days.isError || needsRefresh) && (
          <button
            type="button"
            className="btn"
            disabled={busy || days.isFetching}
            onClick={() =>
              void reload().catch((cause: unknown) =>
                setError(cause instanceof Error ? cause : new Error("予定を読み直せませんでした")),
              )
            }
          >
            予定を読み直す
          </button>
        )}
        {error && ready && remaining.length === 0 ? (
          <>
            <p className="text-sm">選んだ日にはすでに運動が入っています。</p>
            <button type="button" className="btn-primary" onClick={onClose}>
              閉じる
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn-primary"
            disabled={!ready || busy || remaining.length === 0}
            onClick={() => void submit()}
          >
            {busy ? "登録中…" : `${remaining.length}日分を予定に入れる`}
          </button>
        )}
      </div>
    </Accordion>
  );
};
