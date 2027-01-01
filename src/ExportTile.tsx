import { useState } from "react";

import { addDays, today } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { type CsvFile, prepareCsv, saveCsv } from "./exportCsv.ts";
import { ICON } from "./icons.ts";
import { Icon, Tile } from "./ui.tsx";

export const ExportTile = () => {
  const [from, setFrom] = useState(() => addDays(today(), -29));
  const [to, setTo] = useState(today);
  const [files, setFiles] = useState<CsvFile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [saved, setSaved] = useState(false);
  const run = async (save: boolean) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      if (save && files) {
        await saveCsv(files);
        setSaved(true);
      } else {
        setFiles(null);
        setFiles(await prepareCsv(from, to));
      }
    } catch (cause) {
      if (!(cause instanceof Error && cause.name === "AbortError")) {
        setError(new Error("書き出せませんでした。もう一度お試しください"));
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Tile
      title="記録の書き出し"
      icon={ICON.table}
      summary={<span className="text-body text-sub">運動と体調を CSV で保存</span>}
    >
      <p className="text-body text-sub">実施した運動と体調を、2つの CSV ファイルにします。</p>
      <form
        className="grid gap-4"
        onChange={() => {
          setFiles(null);
          setSaved(false);
          setError(null);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void run(false);
        }}
      >
        <div className="grid grid-cols-2 gap-4">
          <label className="grid min-w-0 gap-2 text-note text-sub">
            開始日
            <input
              className="field min-w-0"
              type="date"
              required
              value={from}
              max={to}
              disabled={busy}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="grid min-w-0 gap-2 text-note text-sub">
            終了日
            <input
              className="field min-w-0"
              type="date"
              required
              value={to}
              min={from}
              max={today()}
              disabled={busy}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
        <button className="btn with-icon" disabled={busy}>
          <Icon small path={ICON.table} />
          {busy ? "処理中…" : "CSV を用意する"}
        </button>
        {files && (
          <button
            className="btn with-icon"
            type="button"
            disabled={busy}
            onClick={() => void run(true)}
          >
            <Icon small path={ICON.down} />
            保存する
          </button>
        )}
        <p role="status" className="text-note text-sub">
          {saved
            ? "保存先へ渡しました"
            : files
              ? "用意できました。「保存する」を押してください。"
              : "期間を選んで CSV を用意してください。"}
        </p>
        <ErrorText error={error} />
      </form>
    </Tile>
  );
};
