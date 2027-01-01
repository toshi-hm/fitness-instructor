import { useQueryClient } from "@tanstack/react-query";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { ApiError, GOOGLE_RESULT, today, useAction, useGoogle } from "./api.ts";
import { ErrorText } from "./ErrorText.tsx";
import { HowToList } from "./HowTo.tsx";
import { ICON } from "./icons.ts";
import type { HowToFilter } from "./muscles.ts";
import { NATIVE, tellShell } from "./native.ts";
import { navigate, setPrefs, usePrefs } from "./prefs.ts";
import { Records } from "./Records.tsx";
import { Settings } from "./Settings.tsx";
import { showUnsaved, useDrag, useSwipe } from "./swipe.ts";
import { Toaster } from "./Toaster.tsx";
import { DayHeader, Today } from "./Today.tsx";
import { Icon, Modal, RadioList, Slider, Switch } from "./ui.tsx";

const TABS = [
  { id: "today", label: "今日", view: null, icon: ICON.today },
  { id: "records", label: "記録", view: Records, icon: ICON.records },
  { id: "howto", label: "やり方", view: HowToList, icon: ICON.howto },
  { id: "settings", label: "設定", view: Settings, icon: ICON.settings },
] as const;
type Tab = (typeof TABS)[number]["id"];

const Login = () => {
  const client = useQueryClient();
  const login = useAction("login");
  const [needsCode, setNeedsCode] = useState(false);
  return (
    <main className="mx-auto max-w-md px-4 pt-24">
      <form
        className="panel grid animate-appear gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const code = form.get("code");
          login.mutate(
            {
              email: String(form.get("email")),
              password: String(form.get("password")),
              ...(code ? { code: String(code) } : {}),
            },
            {
              onSuccess: ({ mfa }) => (mfa ? setNeedsCode(true) : void client.resetQueries()),
            },
          );
        }}
      >
        <h1 className="text-2xl font-bold">fitness-instructor</h1>
        <p className="text-body text-sub">housekeeper と同じアカウントでログインします。</p>
        <label className="grid gap-2 text-sm">
          メールアドレス
          <input className="field" name="email" type="email" autoComplete="username" required />
        </label>
        <label className="grid gap-2 text-sm">
          パスワード
          <input
            className="field"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        {needsCode && (
          <label className="grid gap-2 text-sm">
            認証アプリの確認コード（6 桁）
            <input
              className="field"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              required
              autoFocus
            />
          </label>
        )}
        <ErrorText error={login.error} />
        <button className="btn-primary" disabled={login.isPending}>
          ログイン
        </button>
      </form>
    </main>
  );
};

/** スマホでは引き出しの中、広い画面では左に常に出す */
const SideContent = ({ tab, onSelect }: { tab: Tab; onSelect: (tab: Tab) => void }) => {
  const prefs = usePrefs();
  return (
    <div className="grid gap-6">
      <nav aria-label="メニュー" className="grid gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`flex min-h-12 items-center gap-4 rounded-full px-4 text-sm font-semibold transition duration-300 ease-spring active:scale-95 ${t.id === tab ? "bg-accent text-on-accent" : "hover:bg-soft"}`}
            aria-current={t.id === tab ? "page" : undefined}
            onClick={() => onSelect(t.id)}
          >
            <Icon path={t.icon} />
            {t.label}
          </button>
        ))}
      </nav>
      <section className="grid gap-2 border-t border-line pt-4">
        <h2 className="text-sm font-bold">この端末の表示</h2>
        <RadioList
          legend="配色"
          options={[
            { value: "auto", label: "端末に合わせる" },
            { value: "light", label: "ライト" },
            { value: "dark", label: "ダーク" },
          ]}
          value={prefs.theme}
          onChange={(theme) => setPrefs({ theme })}
        />
        <Slider
          label="ガラスの透け具合"
          text={`${prefs.glass}%`}
          value={prefs.glass}
          min={0}
          max={100}
          step={10}
          onChange={(glass) => setPrefs({ glass })}
        />
        <Switch
          label="アニメーション"
          checked={prefs.motion}
          onChange={(motion) => setPrefs({ motion })}
        />
      </section>
    </div>
  );
};

export const App = () => {
  // OAuth から戻ったときは結果を見せるため設定を開く
  const [tab, setTab] = useState<Tab>(GOOGLE_RESULT ? "settings" : "today");
  const [menuOpen, setMenuOpen] = useState(false);
  // ログイン状態の確認も兼ねる
  const session = useGoogle();
  const client = useQueryClient();
  const index = TABS.findIndex((t) => t.id === tab);
  // 「今日」に来たときは、いつも今日の日付から始める。「記録」で日付を押したときだけ、その日を開く
  const [date, setDate] = useState(today);
  // 「記録」で部位を押したときだけ、「やり方」をその部位で絞って開く
  const [filter, setFilter] = useState<HowToFilter>();
  const show = (next: Tab, day = today()) => {
    setTab(next);
    setFilter(undefined);
    if (next === "today") setDate(day);
    scrollTo(0, 0);
  };
  // 閉じずに日をまたいだら、開き直したときに新しい今日へ移る。過去の日を見ていたときと、入力中は動かさない
  const lastToday = useRef(date);
  useEffect(() => {
    const onVisible = () => {
      const now = today();
      if (document.visibilityState !== "visible" || now === lastToday.current) return;
      if (document.querySelector("dialog[open], [data-unsaved]")) return;
      const before = lastToday.current;
      lastToday.current = now;
      setDate((shown) => (shown === before ? now : shown));
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  const openDay = (day: string) => {
    // 日をまたいだあとに前の日を開いても、上の onVisible が今日へ動かさないようにする
    lastToday.current = today();
    navigate(() => {
      flushSync(() => show("today", day));
      // 押した日付はシートごと消えるので、キーボードと読み上げの位置を開いた日へ移す
      heading.current?.focus({ preventScroll: true });
    }, "back");
  };
  const openHowTo = (next: HowToFilter) =>
    navigate(() => {
      flushSync(() => {
        show("howto");
        setFilter(next);
      });
      heading.current?.focus({ preventScroll: true });
    });
  // 「今日」の中のスワイプは日付の移動に使う（Today.tsx）
  const neighbor = (step: number) => {
    const next = tab === "today" ? undefined : TABS[index + step];
    return next && (() => show(next.id));
  };
  const tabBar = useRef<HTMLElement>(null);
  const swipe = useSwipe(neighbor(-1), neighbor(1), { indicatorRef: tabBar });
  const select = (next: Tab) => {
    setMenuOpen(false);
    if (showUnsaved()) return;
    if (next === tab) {
      show(next);
      return;
    }
    navigate(() => show(next), TABS.findIndex((t) => t.id === next) < index ? "back" : "forward");
  };
  const loggedOut = session.error instanceof ApiError && session.error.status === 401;
  const { theme } = usePrefs();
  const selectRef = useRef(select);
  useEffect(() => {
    selectRef.current = select;
  });
  // iPhone アプリのタブバーと、選んでいるタブやシートの開閉をそろえる
  useEffect(() => {
    if (!NATIVE) return;
    const report = () =>
      tellShell({ tab, theme, bar: !loggedOut && !document.querySelector("dialog[open]") });
    const onSelect = (e: Event) => {
      const next = TABS.find((t) => t.id === (e as CustomEvent<string>).detail);
      if (next) selectRef.current(next.id);
      report();
    };
    const onRefresh = async () => {
      // 読み込み中だと、送る前の値のまま残る
      await client.cancelQueries({ queryKey: ["days"] });
      void client.invalidateQueries({ queryKey: ["days"] });
    };
    report();
    const observer = new MutationObserver(report);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ["open"],
    });
    addEventListener("shell-select", onSelect);
    addEventListener("shell-refresh", onRefresh);
    return () => {
      observer.disconnect();
      removeEventListener("shell-select", onSelect);
      removeEventListener("shell-refresh", onRefresh);
    };
  }, [tab, theme, loggedOut, client]);
  // タブの上で指をすべらせると、選んだ印がついてくる
  const [slide, setSlide] = useState<number | null>(null);
  const tabAt = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const position = ((e.clientX - box.left) / box.width) * TABS.length - 0.5;
    return Math.min(TABS.length - 1, Math.max(0, position));
  };
  const tabDrag = useDrag(
    "x",
    (e) => setSlide(tabAt(e)),
    (e, _, done) => {
      setSlide(null);
      const target = TABS[Math.round(tabAt(e))];
      if (done && target && target.id !== tab && !showUnsaved()) select(target.id);
    },
  );
  if (loggedOut) return <Login />;
  const { label, view: View } = TABS[index] ?? TABS[0];
  return (
    <>
      <aside className="glass-float fixed inset-y-4 left-4 hidden w-64 overflow-y-auto rounded-4xl p-4 lg:block">
        <p className="px-4 pb-4 font-bold">fitness-instructor</p>
        <SideContent tab={tab} onSelect={select} />
      </aside>
      <Modal variant="drawer" title="メニュー" open={menuOpen} onClose={() => setMenuOpen(false)}>
        <SideContent tab={tab} onSelect={select} />
      </Modal>

      <div className="overflow-x-clip lg:pl-72">
        <div className="mx-auto max-w-6xl flex min-h-dvh flex-col px-4 pt-[max(8px,env(safe-area-inset-top))] pb-[calc(max(16px,env(safe-area-inset-bottom))+var(--bar))] md:px-6 lg:px-8 lg:pt-6 lg:pb-6">
          <header className="flex min-h-12 items-center gap-2">
            <button
              className="btn-icon glass lg:hidden"
              aria-label="メニューを開く"
              onClick={() => setMenuOpen(true)}
            >
              <Icon path={ICON.menu} />
            </button>
            {View ? (
              <h1
                key={tab}
                ref={heading}
                tabIndex={-1}
                className="animate-fade rounded-2xl pl-2 text-xl font-bold lg:pl-0"
              >
                {label}
              </h1>
            ) : (
              <DayHeader date={date} onSelect={setDate} headingRef={heading} />
            )}
          </header>
          <main
            className="@container flex grow flex-col pt-2 md:pt-4"
            style={{ viewTransitionName: "page" }}
            {...swipe}
          >
            {View ? (
              <View onOpenDay={openDay} onOpenHowTo={openHowTo} filter={filter} />
            ) : (
              <Today date={date} onSelect={setDate} />
            )}
          </main>
        </div>
      </div>

      <Toaster />
      <nav
        ref={tabBar}
        aria-label="タブ"
        className="glass-float fixed inset-x-4 bottom-[max(16px,env(safe-area-inset-bottom))] mx-auto max-w-md rounded-full p-2 in-data-native:hidden lg:hidden"
        style={{ viewTransitionName: "tabs" }}
      >
        <div className="relative grid grid-cols-4" {...tabDrag}>
          <span
            aria-hidden="true"
            className={`absolute inset-y-0 left-0 w-1/4 rounded-full bg-soft ease-spring in-data-dragging:transition-none ${slide === null ? "transition-transform duration-500" : ""}`}
            style={{
              transform: `translateX(calc(clamp(0, ${slide ?? index} + var(--drag, 0), ${TABS.length - 1}) * 100%))`,
            }}
          />
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`relative grid min-h-12 place-content-center justify-items-center text-xs font-semibold transition duration-300 ease-spring active:scale-90 ${t.id === tab ? "text-accent" : "text-sub"}`}
              aria-current={t.id === tab ? "page" : undefined}
              onClick={() => select(t.id)}
            >
              <Icon path={t.icon} />
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
};
