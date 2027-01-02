import { useEffect, useRef, useState } from "react";

import type { Workout } from "../shared/schema.ts";
import { addDays, formatDate, today, useAction, useDays, useHistory } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { ICON } from "./icons.ts";
import { showToast } from "./toast.ts";
import { Accordion, Amount, Icon, Segmented, Stat } from "./ui.tsx";
import {
  assignWeek,
  lastWeek,
  pendingCopies,
  pendingWeek,
  type Planned,
  saveWeek,
} from "./weekPlan.ts";

interface WeekPlanProps {
  history: Workout[] | undefined;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}

type Source = "menu" | "last" | "next";

export const WeekPlan = (props: WeekPlanProps) => {
  const [source, setSource] = useState<Source>("menu");
  return (
    <Accordion title="1週間分をまとめて入れる">
      <div className="grid gap-2">
        <fieldset className="min-w-0" disabled={props.busy}>
          <Segmented
            legend="入れる内容"
            hideLegend
            name="week-source"
            defaultValue={source}
            options={[
              { value: "menu", label: "おすすめ" },
              { value: "last", label: "先週と同じ" },
              { value: "next", label: "来週へ" },
            ]}
            onChange={(value) => setSource(value as Source)}
          />
        </fieldset>
        <WeekList key={source} source={source} {...props} />
      </div>
    </Accordion>
  );
};

const WeekList = ({
  source,
  history,
  busy,
  onBusy,
  onClose,
}: WeekPlanProps & { source: Source }) => {
  const copy = source !== "menu";
  const next = source === "next";
  const [start] = useState(today);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const days = useDays(next ? addDays(start, 7) : start);
  const past = useHistory();
  const add = useAction("addWorkout");
  const remove = useAction("deleteWorkout");
  const [picked, setPicked] = useState<string[] | null>(null);
  const [saved, setSaved] = useState<{ key: string; id: string }[]>([]);
  const [attempted, setAttempted] = useState<ReadonlySet<string>>(new Set());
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
  const savedKeys = new Set(saved.map((s) => s.key));
  const loadError = days.error ?? (copy ? past.error : null);
  const ready =
    days.data &&
    !days.isPlaceholderData &&
    !days.isFetching &&
    !loadError &&
    !needsRefresh &&
    (!copy || (past.data && !past.isFetching));
  const copies = copy
    ? lastWeek(
        past.data ?? [],
        workouts,
        start,
        next ? start : addDays(start, -7),
        next ? addDays(start, 7) : start,
      )
    : [];
  const selected =
    picked ?? (copy ? copies.map((c) => c.key) : [start, addDays(start, 2), addDays(start, 4)]);
  const buildPlan = (): (Planned & { key: string })[] =>
    copy
      ? copies.filter((c) => !c.blocked && selected.includes(c.key))
      : assignWeek(
          selected.filter((date) => !occupied.has(date)),
          history,
        ).map((p) => ({ ...p, key: p.date }));
  const [submitted, setSubmitted] = useState<{
    plan: ReturnType<typeof buildPlan>;
    before: ReadonlySet<string>;
    copies: typeof copies;
  } | null>(null);
  const plan = submitted?.plan ?? buildPlan();
  const open = copy
    ? submitted
      ? pendingCopies(plan, workouts, submitted.before, saved, attempted)
      : plan.filter((p) => copies.some((c) => c.key === p.key && !c.blocked))
    : pendingWeek(plan, workouts);
  const remaining = open.filter((p) => !savedKeys.has(p.key));
  const rows = copy
    ? submitted
      ? submitted.copies.map((p) =>
          plan.some((item) => item.key === p.key)
            ? {
                ...p,
                blocked:
                  savedKeys.has(p.key) || remaining.some((r) => r.key === p.key)
                    ? null
                    : "すでに入っています",
              }
            : p,
        )
      : copies
    : dates.map((date) => ({
        key: date,
        date,
        menu: plan.find((p) => p.date === date)?.menu,
        blocked: occupied.has(date) ? "運動があるため選べません" : null,
      }));
  const unit = copy ? "件" : "日分";
  const reload = async () => {
    setNeedsRefresh(true);
    await days.refetch({ throwOnError: true });
    if (copy && past.isError) await past.refetch({ throwOnError: true });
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
    // 開いたまま日付が変わると、過ぎた日に入ってしまう
    if (today() !== start) {
      setError(new Error("日付が変わりました。画面を開き直してください"));
      return;
    }
    sending.current = true;
    onBusy(true);
    setError(null);
    // 途中から再開するときも、確認したメニューのまま登録する。
    if (!submitted) setSubmitted({ plan, before: new Set(workouts.map((w) => w.id)), copies });
    const inserted = [...saved];
    try {
      await saveWeek(
        remaining,
        add.mutateAsync,
        ({ id }, { key }) => {
          inserted.push({ key, id });
          setSaved([...inserted]);
        },
        reload,
        ({ key }) => setAttempted((previous) => new Set([...previous, key])),
      );
      if (mounted.current) onClose();
      showToast(
        error ? "予定を確認し、残りを登録しました" : `${inserted.length}${unit}を予定に入れました`,
        undo(inserted),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error("予定を保存できませんでした"));
      if (!mounted.current) {
        showToast(
          `${inserted.length}${unit}の保存を確認しました。途中で止まったため予定を確認してください`,
          undo(inserted),
        );
      }
    } finally {
      sending.current = false;
      onBusy(false);
    }
  };

  return (
    <div className="grid gap-2">
      <p className="text-note text-sub">
        {next
          ? "今週した運動を、来週の同じ曜日に入れます。"
          : copy
            ? "先週した運動を、今週の同じ曜日に入れます。"
            : "運動する日を選んでください。"}
      </p>
      {!copy && !history && (
        <p className="text-note text-sub">履歴が読めるまでは、メニューの並び順で選びます。</p>
      )}
      {!ready && !loadError && (
        <p role="status" className="text-sm">
          予定を確認中です
        </p>
      )}
      {copy && past.data && rows.length === 0 && (
        <p className="text-sm">
          {next ? "今週した運動はまだありません。" : "先週の運動はありません。"}
        </p>
      )}
      {rows.map(({ key, date, menu, blocked: reason }) => {
        const added = savedKeys.has(key);
        const blocked = reason !== null && !added;
        return (
          <label
            key={key}
            className={`flex min-h-12 items-center gap-4 rounded-2xl px-4 py-2 text-sm ${blocked ? "" : "bg-soft"}`}
          >
            <input
              type="checkbox"
              className="size-6 shrink-0 accent-accent"
              checked={
                !blocked && (submitted ? plan.some((p) => p.key === key) : selected.includes(key))
              }
              disabled={!ready || busy || blocked || submitted !== null}
              onChange={(e) =>
                setPicked(e.target.checked ? [...selected, key] : selected.filter((k) => k !== key))
              }
            />
            <span className="grid min-w-0 flex-1">
              <span className="font-bold">{formatDate(date)}</span>
              <span className="truncate text-note text-sub">
                {[
                  added ? "登録済み" : reason,
                  (copy || (!added && !blocked)) && (menu?.title ?? "休む日"),
                ]
                  .filter(Boolean)
                  .join("・")}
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
          {saved.length}
          {unit}の登録を確認しました。
          {error
            ? "応答が届かなかった分も、保存されていることがあります。"
            : "登録済みの分はもう一度入れません。"}
        </p>
      )}
      <ErrorText error={error ?? loadError} />
      {(loadError || needsRefresh) && (
        <button
          type="button"
          className="btn"
          disabled={busy || days.isFetching || past.isFetching}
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
      ) : rows.length === 0 ? null : (
        <button
          type="button"
          className="btn-primary"
          disabled={!ready || busy || remaining.length === 0}
          onClick={() => void submit()}
        >
          {busy ? "登録中…" : `${remaining.length}${unit}を予定に入れる`}
        </button>
      )}
    </div>
  );
};
