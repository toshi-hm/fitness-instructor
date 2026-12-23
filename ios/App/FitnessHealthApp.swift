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
  @State private var hasToken = Token.load() != nil
  @State private var input = ""
  @State private var sending = false
  @State private var message = ""
  @State private var failed = false
  @State private var steps: [(day: Date, value: Double)] = []

  var body: some View {
    NavigationStack {
      Form {
        if hasToken {
          Section {
            Button(sending ? "送信中…" : "今すぐ送る") { Task { await send() } }
              .disabled(sending)
            if !message.isEmpty {
              Text(message).font(.footnote).foregroundStyle(failed ? .red : .secondary)
            }
          } footer: {
            Text("開くたびに、直近\(Payload.length)日分を送ります。")
          }
          Section("この iPhone で読んだ歩数") {
            ForEach(steps.reversed(), id: \.day) { item in
              LabeledContent(
                item.day.formatted(.dateTime.month().day().weekday()),
                value: Int(item.value.rounded()).formatted())
            }
          }
        }
        Section {
          SecureField("HEALTH_TOKEN", text: $input)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
          Button(hasToken ? "トークンを入れ替える" : "保存して送る") { saveToken() }
            .disabled(input.isEmpty || sending)
          if !hasToken && !message.isEmpty {
            Text(message).font(.footnote).foregroundStyle(.red)
          }
        } footer: {
          if let expiry = Self.expiry {
            Text("署名の期限: \(expiry.formatted(date: .long, time: .shortened))。切れる前に Mac から入れ直してください。")
          }
        }
      }
      .navigationTitle("Fitness 送信")
    }
    // task(id:) だと、許可の画面が出て phase が変わったときに送信が取り消される
    .onChange(of: phase, initial: true) {
      if phase == .active && hasToken { Task { await send() } }
    }
  }

  private func saveToken() {
    do {
      try Token.save(input.trimmingCharacters(in: .whitespacesAndNewlines))
      input = ""
      hasToken = true
      Task { await send() }
    } catch {
      message = error.localizedDescription
      failed = true
    }
  }

  private func send() async {
    if sending { return }
    sending = true
    defer { sending = false }
    do {
      try await HealthSync.authorize()
      steps = try await HealthSync.dailySteps(days: 7)
      message = try await HealthSync.send()
      failed = false
    } catch {
      message = error.localizedDescription
      failed = true
    }
  }

  /// 署名に含まれる期限。無料の署名は 7 日で切れる
  private static let expiry: Date? = {
    guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
      let data = try? Data(contentsOf: url),
      let start = data.range(of: Data("<?xml".utf8)),
      let end = data.range(of: Data("</plist>".utf8)),
      let plist = try? PropertyListSerialization.propertyList(
        from: data[start.lowerBound..<end.upperBound], format: nil) as? [String: Any]
    else { return nil }
    return plist["ExpirationDate"] as? Date
  }()
}
