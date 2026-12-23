import type { Day, Goals } from "../shared/schema.ts";
import { today, useAction, useDays } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { markUnsaved } from "./swipe.ts";
import { CountUp, Ring, Tile } from "./ui.tsx";

const Gauge = ({
  label,
  value,
  goal,
  unit,
  note,
}: {
  label: string;
  value: number | null;
  goal: number | null;
  unit: string;
  note?: string | false;
}) => {
  const reached = goal !== null && value !== null && value >= goal;
  return (
    <div className="grid content-start justify-items-center text-center lg:gap-2">
      <dt className="text-xs font-semibold lg:text-sm">{label}</dt>
      <dd className="grid w-full max-w-36">
        <Ring ratio={goal === null ? 0 : (value ?? 0) / goal}>
          <p className="num leading-tight font-bold lg:text-2xl">
            {value === null ? "—" : <CountUp value={value} />}
          </p>
          <p className="text-xs text-sub">{unit}</p>
        </Ring>
        <p className={`text-xs ${reached ? "font-bold text-accent" : "text-sub"}`}>
          {reached ? note || "達成" : goal === null ? "目標なし" : `/ ${goal.toLocaleString()}`}
        </p>
      </dd>
    </div>
  );
};

export const Progress = ({
  day,
  goals,
  weekMinutes,
}: {
  day: Day;
  goals: Goals;
  weekMinutes: number;
}) => {
  const over = goals.intake_kcal === null ? 0 : day.intake_kcal - goals.intake_kcal;
  const active = day.health?.active_kcal ?? null;
  return (
    <section aria-label="目標の進み具合" className="panel grid gap-2 short:py-2 lg:gap-4">
      <dl className="grid grid-cols-4 gap-2 lg:grid-cols-2 lg:gap-4">
        <Gauge
          label="食べた"
          value={day.intake_kcal}
          goal={goals.intake_kcal}
          unit="kcal"
          note={over > 0 && `${over.toLocaleString()} 超過`}
        />
        <Gauge label="たんぱく質" value={day.intake_protein_g} goal={goals.protein_g} unit="g" />
        <Gauge label="歩数" value={day.health?.steps ?? null} goal={goals.steps} unit="歩" />
        <Gauge label="週の運動" value={weekMinutes} goal={goals.weekly_minutes} unit="分" />
      </dl>
      <p className="text-xs text-sub short:sr-only">
        {[
          `運動で ${day.burned_kcal.toLocaleString()}kcal 消費`,
          active !== null && `活動全体 ${active.toLocaleString()}kcal`,
          day.unestimated_meals > 0 && `kcal 未推定の食事 ${day.unestimated_meals}品`,
        ]
          .filter(Boolean)
          .join("・")}
      </p>
    </section>
  );
};

const FIELDS = [
  {
    name: "intake_kcal",
    short: "食べる",
    unit: "kcal",
    label: "食べる量（1日 kcal）",
    min: 500,
    max: 10_000,
    step: 1,
  },
  {
    name: "protein_g",
    short: "たんぱく質",
    unit: "g",
    label: "たんぱく質（1日 g）",
    min: 1,
    max: 500,
    step: 1,
  },
  {
    name: "steps",
    short: "1日",
    unit: "歩",
    label: "歩数（1日）",
    min: 100,
    max: 100_000,
    step: 1,
  },
  {
    name: "weekly_minutes",
    short: "週",
    unit: "分",
    label: "運動（1週間の分）",
    min: 1,
    max: 5000,
    step: 1,
  },
  {
    name: "weight_kg",
    short: "体重",
    unit: "kg",
    label: "体重（kg）",
    min: 20,
    max: 400,
    step: 0.1,
  },
] as const;

export const GoalsForm = () => {
  const { data, error } = useDays(today());
  const save = useAction("putGoals");
  const set = FIELDS.filter((f) => (data?.goals[f.name] ?? null) !== null);
  return (
    <Tile
      title="目標"
      summary={
        <span className="text-sm text-sub">
          {set.length === 0
            ? "まだ決めていません"
            : set
                .map((f) => `${f.short} ${data?.goals[f.name]?.toLocaleString()}${f.unit}`)
                .join("・")}
        </span>
      }
    >
      <p className="text-sm text-sub">
        決めた項目だけ「今日」と「記録」に進み具合が出ます。Muse も提案の前に読みます。
      </p>
      <ErrorText error={error} />
      {data && !data.stored && (
        <form
          key={JSON.stringify(data.goals)}
          className="grid grid-cols-2 items-end gap-4"
          onChange={markUnsaved}
          onSubmit={(e) => {
            e.preventDefault();
            const target = e.currentTarget;
            // 保存後の読み直しでフォームが作り直されても閉じられるよう、先に控える
            const dialog = target.closest("dialog");
            const form = new FormData(target);
            const num = (name: keyof Goals) => (form.get(name) ? Number(form.get(name)) : null);
            save.mutate(
              {
                intake_kcal: num("intake_kcal"),
                protein_g: num("protein_g"),
                steps: num("steps"),
                weekly_minutes: num("weekly_minutes"),
                weight_kg: num("weight_kg"),
              },
              {
                onSuccess: () => {
                  delete target.dataset.unsaved;
                  dialog?.close();
                },
              },
            );
          }}
        >
          {FIELDS.map((f) => (
            <label key={f.name} className="grid gap-2 text-xs text-sub">
              {f.label}
              <input
                className="field text-ink"
                name={f.name}
                type="number"
                inputMode="decimal"
                min={f.min}
                max={f.max}
                step={f.step}
                placeholder="なし"
                defaultValue={data.goals[f.name] ?? ""}
              />
            </label>
          ))}
          <button className="btn" disabled={save.isPending}>
            目標を保存
          </button>
          <div className="col-span-2">
            <ErrorText error={save.error} />
          </div>
        </form>
      )}
    </Tile>
  );
};
