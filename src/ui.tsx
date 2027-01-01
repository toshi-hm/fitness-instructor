import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { ICON } from "./icons.ts";
import { motionOn } from "./prefs.ts";
import { useDrag } from "./swipe.ts";
import { useSeen } from "./useSeen.ts";

/** small は文字に添える大きさ。縮めても線が細く見えないよう、太さを足す */
export const Icon = ({ path, small = false }: { path: string; small?: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    className={`shrink-0 fill-none stroke-current ${small ? "size-[1rem] stroke-[2.5]" : "size-6 stroke-2"}`}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={path} />
  </svg>
);

/** 数値と、小さく添えた単位 */
export const Amount = ({ value, unit }: { value: ReactNode; unit: string }) => (
  <span className="num font-bold whitespace-nowrap">
    {value}
    <span className="text-unit text-sub">{unit}</span>
  </span>
);

/** 見出しをアイコンにした値。label は読み上げ用 */
export const Stat = ({
  icon,
  label,
  children,
}: {
  icon: string;
  label: string;
  children: ReactNode;
}) => (
  <span className="with-icon max-w-full justify-start">
    <span className="text-sub">
      <Icon small path={icon} />
    </span>
    <span className="sr-only">{label}</span>
    <span className="min-w-0">{children}</span>
  </span>
);

/** アイコン、項目名、大きな数値の組 */
export const Metric = ({
  icon,
  label,
  value,
  unit,
}: {
  icon: string;
  label: string;
  value: ReactNode;
  unit: string;
}) => (
  <span className="flex min-w-0 items-center gap-2">
    <span className="grid size-[2rem] shrink-0 place-items-center rounded-full bg-soft text-accent">
      <Icon small path={icon} />
    </span>
    <span className="grid min-w-0">
      <span className="text-note text-sub">{label}</span>
      <span className="text-xl leading-tight">
        <Amount value={value} unit={unit} />
      </span>
    </span>
  </span>
);

/** sheet は確認や入力、drawer は左から出るメニュー */
export const Modal = ({
  title,
  open,
  onClose,
  variant = "sheet",
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  variant?: "sheet" | "drawer";
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  // シートは見出しを下へ、引き出しは左へ払うと閉じる
  const drawer = variant === "drawer";
  const drag = useDrag(
    drawer ? "x" : "y",
    (e, distance) => {
      e.currentTarget
        .closest("dialog")
        ?.setAttribute(
          "style",
          `transition: none; transform: ${drawer ? `translateX(${Math.min(0, distance)}px)` : `translateY(${Math.max(0, distance)}px)`}`,
        );
    },
    (e, distance, done) => {
      const dialog = e.currentTarget.closest("dialog");
      dialog?.removeAttribute("style");
      if (done && distance < 0 === drawer) dialog?.close();
    },
  );
  const shape =
    variant === "sheet"
      ? "sheet mt-auto max-h-[88dvh] w-full max-w-none rounded-t-4xl pb-[env(safe-area-inset-bottom)] md:m-auto md:max-w-lg md:rounded-4xl md:pb-0"
      : "drawer mr-auto h-dvh max-h-none w-72 max-w-[88vw] rounded-r-4xl pt-[env(safe-area-inset-top)]";
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`glass-float overflow-y-auto overscroll-contain text-ink ${shape}`}
      // 別のシートへ切り替えて閉じたときは、もう open ではないので知らせない
      onClose={(e) => e.target === e.currentTarget && open && onClose()}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      {...(drawer && drag)}
    >
      <div className="@container grid grid-cols-1 gap-4 p-4 md:p-6">
        <header
          className={`relative flex items-center justify-between gap-4 ${drawer ? "" : "before:absolute before:-top-2 before:left-1/2 before:h-1 before:w-10 before:-translate-x-1/2 before:rounded-full before:bg-sub/50 md:before:hidden"}`}
          {...(!drawer && drag)}
        >
          <h2 id={titleId} className="text-head">
            {title}
          </h2>
          <button type="button" className="btn-icon" aria-label="閉じる" onClick={onClose}>
            <Icon path={ICON.close} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
};

/** 要点だけを見せるカード。押すと詳しい内容がシートで開く */
export const Tile = ({
  title,
  icon,
  summary,
  lazy = false,
  children,
}: {
  title: string;
  icon?: string;
  summary: ReactNode;
  /** 開くまで中身を作らない。入力欄があるときは、閉じても入力が残るよう使わない */
  lazy?: boolean;
  children: ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="panel flex min-w-0 flex-col gap-2 text-left short:py-2 transition duration-300 ease-spring active:scale-95"
        onClick={() => setOpen(true)}
      >
        <span className="flex w-full items-center gap-2 text-sm font-bold">
          {icon && (
            <span className="text-accent">
              <Icon small path={icon} />
            </span>
          )}
          <span className="min-w-0 flex-1">{title}</span>
          <span className="text-sub">
            <Icon small path={ICON.right} />
          </span>
        </span>
        {summary}
      </button>
      <Modal title={title} open={open} onClose={() => setOpen(false)}>
        {(!lazy || open) && children}
      </Modal>
    </>
  );
};

export const Accordion = ({
  title,
  children,
  className = "",
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <button
        type="button"
        className="flex min-h-12 w-full items-center justify-between gap-4 text-left text-sm font-semibold"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {title}
        <span className={`transition duration-300 ease-spring ${open ? "rotate-180" : ""}`}>
          <Icon path={ICON.expand} />
        </span>
      </button>
      <div
        id={id}
        inert={!open}
        // 閉じた中の値が範囲の外だと、理由が見えないまま保存できない
        onInvalidCapture={() => setOpen(true)}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="pt-2">{children}</div>
        </div>
      </div>
    </div>
  );
};

/** ボタンから開く操作の一覧 */
export const Menu = ({
  label,
  icon,
  items,
}: {
  label: string;
  icon: string;
  items: { label: string; icon: string; danger?: boolean; onSelect: () => void }[];
}) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        // ダイアログの中で使うとき、一覧だけを閉じる
        e.preventDefault();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        className="btn-icon"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon path={icon} />
      </button>
      {open && (
        <ul className="absolute top-14 right-0 z-10 w-[min(14rem,80vw)] origin-top-right animate-pop rounded-3xl border border-line bg-panel p-2 shadow-xl">
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                className={`flex min-h-12 w-full items-center gap-4 rounded-2xl px-4 text-left text-sm font-semibold hover:bg-soft ${item.danger ? "text-alert" : ""}`}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                <Icon path={item.icon} />
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const Switch = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <label className="relative flex min-h-12 cursor-pointer items-center justify-between gap-4 text-sm">
    {label}
    <input
      type="checkbox"
      role="switch"
      className="peer sr-only"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
    <span
      aria-hidden="true"
      className="relative h-8 w-14 shrink-0 rounded-full bg-sub/50 transition-colors duration-300 peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:top-1 after:left-1 after:size-6 after:rounded-full after:bg-white after:shadow after:transition after:duration-300 after:ease-spring peer-checked:after:translate-x-6"
    />
  </label>
);

export const Slider = ({
  label,
  text,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  /** 今の値の表示（「90秒」など） */
  text: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) => (
  <label className="grid text-sm">
    <span className="flex justify-between gap-4">
      {label}
      <span className="num font-bold">{text}</span>
    </span>
    <input
      type="range"
      className="slider"
      aria-valuetext={text}
      style={{ "--fill": ((value - min) / (max - min)) * 100 } as CSSProperties}
      {...{ min, max, step, value }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </label>
);

interface Option {
  value: string;
  label: string;
  /** 文字の上に置く */
  icon?: string | undefined;
}

/** 横に並べて 1 つ選ぶ。選んだ印がすべって動く。フォームでは name で読める */
export const Segmented = ({
  legend,
  hideLegend = false,
  name,
  options,
  defaultValue,
  onChange,
}: {
  legend: string;
  hideLegend?: boolean;
  name: string;
  options: Option[];
  defaultValue: string;
  onChange?: (value: string) => void;
}) => {
  const [value, setValue] = useState(defaultValue);
  const index = options.findIndex((o) => o.value === value);
  // 数が多いものは、文字に対して幅が足りなければ段を分ける。印はすべらせず、選んだ所に付ける
  const many = options.length > 4;
  return (
    <fieldset className={many ? "@container" : ""}>
      <legend className={hideLegend ? "sr-only" : "pb-2 text-xs text-sub"}>{legend}</legend>
      <div
        className={`relative grid min-h-12 grid-cols-[repeat(var(--count),minmax(0,1fr))] rounded-full bg-line/40 shadow-inner ${many ? "@max-[20rem]:grid-cols-[repeat(auto-fit,minmax(5rem,1fr))] @max-[20rem]:rounded-3xl" : ""}`}
        style={{ "--count": options.length } as CSSProperties}
      >
        <span
          aria-hidden="true"
          className={`glass absolute inset-y-0 left-0 rounded-full transition-transform duration-500 ease-spring ${many ? "@max-[20rem]:hidden" : ""}`}
          style={{
            width: `${100 / options.length}%`,
            transform: `translateX(${Math.max(0, index) * 100}%)`,
          }}
        />
        {options.map((o) => (
          <label
            key={o.value}
            className={`${many ? "text-xs break-keep md:text-sm @max-[20rem]:has-checked:glass" : "text-sm"} relative grid min-h-12 cursor-pointer place-items-center rounded-full text-center transition-colors has-checked:font-bold has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent`}
          >
            <input
              className="sr-only"
              type="radio"
              name={name}
              value={o.value}
              checked={o.value === value}
              onChange={() => {
                setValue(o.value);
                onChange?.(o.value);
              }}
            />
            <span className="grid justify-items-center">
              {o.icon && <Icon path={o.icon} />}
              <span>
                {o.label.split("・").map((part, i) => (
                  // 幅が足りなければ「・」のあとで折り返す
                  <Fragment key={part}>
                    {i > 0 && (
                      <>
                        ・<wbr />
                      </>
                    )}
                    {part}
                  </Fragment>
                ))}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};

/** 縦に並べて 1 つ選ぶ */
export const RadioList = <T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) => {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-xs text-sub">{legend}</legend>
      {options.map((o) => (
        <label
          key={o.value}
          className="relative flex min-h-12 cursor-pointer items-center gap-4 text-sm"
        >
          <input
            type="radio"
            name={name}
            className="peer sr-only"
            checked={o.value === value}
            onChange={() => onChange(o.value)}
          />
          <span
            aria-hidden="true"
            className="grid size-6 place-items-center rounded-full border-2 border-sub transition-colors peer-checked:border-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:size-3 after:scale-0 after:rounded-full after:bg-accent after:transition after:duration-300 after:ease-spring peer-checked:after:scale-100"
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
};

/** 前の値から数え上げる。読み上げには最後の値だけを渡す */
export const CountUp = ({ value, digits = 0 }: { value: number; digits?: number }) => {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const origin = from.current;
    const duration = motionOn() ? 700 : 0;
    let frame = 0;
    const step = (now: number) => {
      const t = duration === 0 ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
      from.current = origin + (value - origin) * (1 - (1 - t) ** 3);
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  const format = (v: number) =>
    v.toLocaleString("ja-JP", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (
    <>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
};

/** 目標までの割合の輪。ratio は 1 で 1 周 */
export const Ring = ({ ratio, children }: { ratio: number; children?: ReactNode }) => {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const filled = seen ? Math.min(1, Math.max(0, ratio)) : 0;
  return (
    <div ref={ref} className="relative grid aspect-square place-items-center">
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r="44" className="fill-none stroke-line/70" strokeWidth="9" />
        {ratio > 0 && (
          <circle
            cx="50"
            cy="50"
            r="44"
            pathLength="1"
            className="fill-none stroke-accent transition-[stroke-dashoffset] duration-1000 ease-out"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray="1 1"
            strokeDashoffset={1 - filled}
          />
        )}
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
};

export const Skeleton = () => (
  <div role="status" className="grid gap-4">
    <span className="sr-only">読み込み中</span>
    {["h-24", "h-64", "h-40"].map((h) => (
      <div
        key={h}
        className={`${h} animate-shimmer rounded-3xl bg-line/40 bg-[linear-gradient(100deg,transparent_30%,var(--color-panel)_50%,transparent_70%)] bg-size-[50%_100%] bg-no-repeat`}
      />
    ))}
  </div>
);
