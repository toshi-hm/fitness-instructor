import type { Day, Goals } from "../shared/schema.ts";
import { today, useAction, useDays } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";

const Meter = ({
  label,
  value,
  goal,
  unit,
  sub,
}: {
  label: string;
  value: number | null;
  goal: number | null;
  unit: string;
  sub?: string | false;
}) => (
  <div className="grid content-start gap-1">
    <dt className="text-sm text-sub">{label}</dt>
    <dd className="grid gap-1.5">
      <p className="leading-none">
        <span className="num text-3xl font-bold">{value?.toLocaleString() ?? "—"}</span>
        <span className="ml-1 text-xs text-sub">{unit}</span>
      </p>
      {goal !== null && (
        <div className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${Math.min(100, ((value ?? 0) / goal) * 100)}%` }}
          />
        </div>
      )}
      {goal !== null && (
        <p className="text-xs text-sub">
          目標 {goal.toLocaleString()}
          {unit}
        </p>
      )}
      {sub && <p className="text-xs text-sub">{sub}</p>}
    </dd>
  </div>
);

export const Progress = ({ day, goals }: { day: Day; goals: Goals }) => {
  const over = goals.intake_kcal === null ? 0 : day.intake_kcal - goals.intake_kcal;
  const active = day.health?.active_kcal ?? null;
  return (
    <dl className="panel grid grid-cols-2 gap-x-6 gap-y-5">
      <Meter
        label="食べた"
        value={day.intake_kcal}
        goal={goals.intake_kcal}
        unit="kcal"
        sub={
          [
            over > 0 && `目標を ${over.toLocaleString()}kcal 超過`,
            day.unestimated_meals > 0 && `ほか ${day.unestimated_meals}品は未推定`,
          ]
            .filter(Boolean)
            .join("、") || false
        }
      />
      <Meter label="たんぱく質" value={day.intake_protein_g} goal={goals.protein_g} unit="g" />
      <Meter label="歩数" value={day.health?.steps ?? null} goal={goals.steps} unit="歩" />
      <Meter
        label="運動で消費"
        value={day.burned_kcal}
        goal={null}
        unit="kcal"
        sub={active !== null && `1日の活動全体では ${active.toLocaleString()}kcal`}
      />
    </dl>
  );
};

const FIELDS = [
  { name: "intake_kcal", label: "食べる量（1日 kcal）", min: 500, max: 10_000, step: 1 },
  { name: "protein_g", label: "たんぱく質（1日 g）", min: 1, max: 500, step: 1 },
  { name: "steps", label: "歩数（1日）", min: 100, max: 100_000, step: 1 },
  { name: "weekly_minutes", label: "運動（1週間の分）", min: 1, max: 5000, step: 1 },
  { name: "weight_kg", label: "体重（kg）", min: 20, max: 400, step: 0.1 },
] as const;

export const GoalsForm = () => {
  const { data, error } = useDays(today(), today());
  const save = useAction("putGoals");
  return (
    <section className="grid gap-3">
      <h2 className="font-bold">目標</h2>
      <p className="text-sm text-sub">
        決めた項目だけ「今日」と「記録」に進み具合が出ます。Muse も提案の前に読みます。
      </p>
      <ErrorText error={error} />
      {data && (
        <form
          key={JSON.stringify(data.goals)}
          className="grid grid-cols-2 items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const num = (name: keyof Goals) => (form.get(name) ? Number(form.get(name)) : null);
            save.mutate({
              intake_kcal: num("intake_kcal"),
              protein_g: num("protein_g"),
              steps: num("steps"),
              weekly_minutes: num("weekly_minutes"),
              weight_kg: num("weight_kg"),
            });
          }}
        >
          {FIELDS.map((f) => (
            <label key={f.name} className="grid gap-1 text-xs text-sub">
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
          <p role="status" className="col-span-2 text-sm text-sub">
            {save.isSuccess && "保存しました"}
          </p>
          <div className="col-span-2">
            <ErrorText error={save.error} />
          </div>
        </form>
      )}
    </section>
  );
};
