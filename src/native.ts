/** iPhone アプリ（ios/App/Web.swift）の中で開いているときだけある */
const shell = (
  globalThis as {
    webkit?: { messageHandlers?: { shell?: { postMessage: (state: ShellState) => void } } };
  }
).webkit?.messageHandlers?.shell;

interface ShellState {
  tab: string;
  /** アプリのタブバーを出すか。ログイン前と、シートを開いている間は隠す */
  bar: boolean;
  theme: "auto" | "light" | "dark";
}

/** タブバーはアプリのものを使うので、画面の中には出さない */
export const NATIVE = shell !== undefined;
if (NATIVE) document.documentElement.dataset.native = "";

export const tellShell = (state: ShellState) => shell?.postMessage(state);
