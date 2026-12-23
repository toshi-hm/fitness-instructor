import AppIntents
import SwiftUI

@main
struct FitnessHealthApp: App {
  var body: some Scene {
    WindowGroup { ContentView() }
  }
}

/// ショートカットのオートメーションから、アプリを開かずに送る
struct SendHealth: AppIntent {
  static let title: LocalizedStringResource = "ヘルスケアを送る"

  func perform() async throws -> some IntentResult & ReturnsValue<String> {
    .result(value: try await HealthSync.send())
  }
}

struct ContentView: View {
  @Environment(\.scenePhase) private var phase
  @State private var web = Web()
  @State private var health = HealthModel()

  private static let pages = [
    (id: "today", label: "今日", icon: "calendar"),
    (id: "records", label: "記録", icon: "chart.bar.fill"),
    (id: "howto", label: "やり方", icon: "book.fill"),
    (id: "settings", label: "設定", icon: "slider.horizontal.3"),
  ]

  var body: some View {
    TabView(selection: Binding(get: { web.selected }, set: { web.select($0) })) {
      ForEach(Self.pages, id: \.id) { page in
        Tab(page.label, systemImage: page.icon, value: page.id) {
          WebTab(web: web)
            // キーボードの分は縮める。全部を無視すると、入力欄がキーボードの下に隠れる
            .ignoresSafeArea(.container)
            .overlay { if let failure = web.failure { offline(failure) } }
            .toolbarVisibility(web.showsBar || web.failure != nil ? .visible : .hidden, for: .tabBar)
        }
      }
      Tab("ヘルスケア", systemImage: "heart.fill", value: Web.health) {
        HealthView(health: health, send: send)
      }
      .badge(health.failed ? Text("!") : nil)
    }
    .preferredColorScheme(web.colorScheme)
    // task(id:) だと、許可の画面が出て phase が変わったときに送信が取り消される
    .onChange(of: phase, initial: true) {
      if phase == .active && health.hasToken { Task { await send() } }
    }
  }

  private func send() async {
    if await health.send() { web.refresh() }
  }

  private func offline(_ failure: String) -> some View {
    ContentUnavailableView {
      Label("開けませんでした", systemImage: "wifi.slash")
    } description: {
      Text(failure)
    } actions: {
      Button("もう一度読み込む") { web.load() }.buttonStyle(.glassProminent)
    }
    .background(.background)
  }
}
