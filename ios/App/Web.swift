import Observation
import SwiftUI
import WebKit

/// PWA を表示する。画面は 1 つだけ作り、タブを替えても同じものを使う
@MainActor @Observable
final class Web: NSObject {
  /// 選んでいるタブ。ヘルスケア以外は PWA のタブ（src/App.tsx の TABS）と同じ名前
  private(set) var selected = "today"
  private(set) var showsBar = true
  private(set) var colorScheme: ColorScheme?
  private(set) var failure: String?

  static let health = "health"
  @ObservationIgnored private var pageTab = "today"
  /// PWA が受け取れるようになる前の操作。最初の知らせが来たら送る
  @ObservationIgnored private var ready = false
  @ObservationIgnored private var pending: [(event: String, detail: String)] = []
  @ObservationIgnored let view: WKWebView
  @ObservationIgnored private let home: URL?

  override init() {
    let host = Bundle.main.object(forInfoDictionaryKey: "APIHost") as? String ?? ""
    home = host.isEmpty ? nil : URL(string: "https://\(host)/")
    view = WKWebView(frame: .zero)
    super.init()
    view.configuration.userContentController.add(self, name: "shell")
    view.configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "exportCsv")
    view.navigationDelegate = self
    view.isOpaque = false
    view.backgroundColor = .systemBackground
    // 余白は PWA が env(safe-area-inset-*) で取る
    view.scrollView.contentInsetAdjustmentBehavior = .never
    load()
  }

  func load() {
    guard let home else {
      failure = "Local.xcconfig に API_HOST を書いて、入れ直してください"
      return
    }
    failure = nil
    ready = false
    view.load(URLRequest(url: home))
  }

  func select(_ tab: String) {
    let returning = ready && selected == Self.health && tab == pageTab
    selected = tab
    // ヘルスケアから戻っただけなら、見ていた日付のままにする
    if tab != Self.health && !returning { send("shell-select", tab) }
  }

  /// ヘルスケアを送ったあと、表示中の記録を読み直す
  func refresh() { send("shell-refresh", "") }

  private func send(_ event: String, _ detail: String) {
    guard ready else {
      // 同じ種類の操作は、最後のものだけ残す
      pending.removeAll { $0.event == event }
      pending.append((event, detail))
      return
    }
    view.callAsyncJavaScript(
      "dispatchEvent(new CustomEvent(event, { detail }))",
      arguments: ["event": event, "detail": detail], in: nil, in: .page)
  }
}

extension Web: WKScriptMessageHandlerWithReply {
  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    guard message.frameInfo.isMainFrame,
      message.frameInfo.securityOrigin.host == home?.host(),
      let files = message.body as? [[String: String]], files.count == 2,
      let presenter = view.window?.rootViewController
    else {
      replyHandler(nil, "共有できませんでした")
      return
    }
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    do {
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      let urls = try files.map { file -> URL in
        guard let name = file["name"], name.hasSuffix(".csv"),
          (name as NSString).lastPathComponent == name, let text = file["text"]
        else { throw CocoaError(.fileWriteInvalidFileName) }
        let url = directory.appendingPathComponent(name)
        try text.write(to: url, atomically: true, encoding: .utf8)
        return url
      }
      var top = presenter
      while let presented = top.presentedViewController { top = presented }
      let share = UIActivityViewController(activityItems: urls, applicationActivities: nil)
      share.popoverPresentationController?.sourceView = view
      share.popoverPresentationController?.sourceRect = view.bounds
      share.completionWithItemsHandler = { _, completed, _, error in
        try? FileManager.default.removeItem(at: directory)
        replyHandler(completed, error?.localizedDescription)
      }
      top.present(share, animated: true)
    } catch {
      try? FileManager.default.removeItem(at: directory)
      replyHandler(nil, "共有できませんでした")
    }
  }
}

extension Web: WKScriptMessageHandler {
  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage
  ) {
    guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == home?.host(),
      let state = message.body as? [String: Any], let tab = state["tab"] as? String
    else { return }
    pageTab = tab
    ready = true
    let waiting = pending
    pending = []
    for item in waiting { send(item.event, item.detail) }
    // 読み込み中に選んだタブは、上で送った結果の知らせで決まる
    let choosing = waiting.contains { $0.event == "shell-select" }
    if selected != Self.health && !choosing { selected = tab }
    showsBar = state["bar"] as? Bool ?? true
    colorScheme = ["light": .light, "dark": .dark][state["theme"] as? String ?? ""]
  }
}

extension Web: WKNavigationDelegate {
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async
    -> WKNavigationActionPolicy
  {
    guard let url = action.request.url else { return .cancel }
    if let frame = action.targetFrame, !frame.isMainFrame { return .allow }
    let inside = action.targetFrame != nil && url.host() == home?.host() && url.port == home?.port
    // Google はアプリ内の画面でのログインを断るので、接続は Safari の PWA で行う
    if inside && url.path() == "/api/google/start" {
      if let home { await UIApplication.shared.open(home) }
      return .cancel
    }
    if inside { return .allow }
    if url.scheme == "https" { await UIApplication.shared.open(url) }
    return .cancel
  }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    let error = error as NSError
    // 別のアプリで開くために止めたときや、読み直したときは失敗ではない
    if error.code == NSURLErrorCancelled || error.domain == "WebKitErrorDomain" { return }
    failure = error.localizedDescription
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }
}

/// 表示中のタブが、共有の画面を自分の中に置く
struct WebTab: UIViewRepresentable {
  let web: Web

  func makeUIView(context: Context) -> UIView { Container(page: web.view) }
  func updateUIView(_ container: UIView, context: Context) {}

  /// 画面に載ってから移す。先に移すと WebKit が非表示とみなし、切り替えの動きが途中で止まる
  private final class Container: UIView {
    private let page: UIView

    init(page: UIView) {
      self.page = page
      super.init(frame: .zero)
    }
    required init?(coder: NSCoder) { fatalError() }

    override func didMoveToWindow() {
      super.didMoveToWindow()
      guard window != nil, page.superview !== self else { return }
      page.frame = bounds
      page.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      addSubview(page)
    }
  }
}
