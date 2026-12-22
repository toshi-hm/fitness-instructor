import { useState } from "react";

import type { DaysResponse } from "../shared/schema.ts";
import { useAction, useGuide } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { Modal } from "./ui.tsx";

/** Muse を API 接続していなくても使えるよう、記録を渡して返事の JSON を取り込む。 */
export const MuseExchange = ({ data, date }: { data: DaysResponse; date: string }) => {
  const guide = useGuide();
  const importPlan = useAction("importPlan");
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);

  const copy = async () => {
    const prompt = `${guide.data}
---
今回は API を使えません。下の記録を読み、${date} 以降の運動の提案と、kcal が null の食事の推定を、
PUT /api/plans の JSON だけで返してください（説明やコメントは不要）。

${JSON.stringify(data)}`;
    try {
      await navigator.clipboard.writeText(prompt);
      setMessage("コピーしました。Muse に貼り付けて、返ってきた JSON を下に貼ってください。");
    } catch {
      setMessage("コピーできませんでした。ブラウザのクリップボード許可を確認してください。");
    }
  };

  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        Muse に相談する（コピー & 貼り付け）
      </button>
      <Modal title="Muse に相談" open={open} onClose={() => setOpen(false)}>
        <p className="text-sm text-sub">
          前後 7 日の食事・運動・体調と、設定のプロフィールをコピーします。
        </p>
        <button className="btn" disabled={!guide.data} onClick={() => void copy()}>
          相談文をコピー
        </button>
        <p role="status" className="text-sm">
          {message}
        </p>
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const target = e.currentTarget;
            const text = String(new FormData(target).get("json"));
            setMessage("");
            let plan: unknown;
            try {
              // ```json ... ``` や前後の説明文が付いていても読む
              plan = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
            } catch {
              setMessage("JSON を読み取れませんでした。Muse の返事をそのまま貼ってください。");
              return;
            }
            importPlan.mutate(plan, {
              onSuccess: (r) => {
                target.reset();
                setMessage(
                  `運動 ${r.workouts.length}件、食事の推定 ${r.meals}件を取り込みました。`,
                );
              },
            });
          }}
        >
          <label className="grid gap-2 text-xs text-sub">
            Muse の返事
            <textarea className="field text-ink" name="json" rows={4} required />
          </label>
          <button className="btn" disabled={importPlan.isPending}>
            取り込む
          </button>
          <ErrorText error={importPlan.error} />
        </form>
      </Modal>
    </>
  );
};
