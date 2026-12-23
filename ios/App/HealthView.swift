import Observation
import SwiftUI

@MainActor @Observable
final class HealthModel {
  private(set) var hasToken = Token.load() != nil
  private(set) var sending = false
  private(set) var message = ""
  private(set) var failed = false
  private(set) var steps: [(day: Date, value: Double)] = []

  /// 送れたら true
  func send() async -> Bool {
    if sending { return false }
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
    return !failed
  }

  func save(token: String) -> Bool {
    do {
      try Token.save(token.trimmingCharacters(in: .whitespacesAndNewlines))
      hasToken = true
    } catch {
      message = error.localizedDescription
      failed = true
      return false
    }
    return true
  }
}

struct HealthView: View {
  let health: HealthModel
  let send: () async -> Void
  @State private var input = ""
  @State private var showsResult = false

  var body: some View {
    NavigationStack {
      Form {
        if health.hasToken {
          Section {
            Button(action: sendAndTell) {
              Text(health.sending ? "送信中…" : "今すぐ送る").frame(maxWidth: .infinity)
            }
            .buttonStyle(.glassProminent)
            .controlSize(.large)
            .disabled(health.sending)
            .listRowInsets(EdgeInsets())
            .listRowBackground(Color.clear)
          } footer: {
            VStack(alignment: .leading, spacing: 8) {
              if !health.message.isEmpty {
                Text(health.message).foregroundStyle(health.failed ? .red : .secondary)
              }
              Text("アプリを開くたびに、直近\(Payload.length)日分を送ります。")
            }
          }
          Section("この iPhone で読んだ歩数") {
            ForEach(health.steps.reversed(), id: \.day) { item in
              LabeledContent(
                item.day.formatted(.dateTime.month().day().weekday()),
                value: Int(item.value.rounded()).formatted())
            }
          }
        }
        Section {
          VStack(alignment: .leading, spacing: 8) {
            Text("HEALTH_TOKEN").font(.footnote).foregroundStyle(.secondary).accessibilityHidden(true)
            SecureField("", text: $input)
              .textFieldStyle(.roundedBorder)
              .textInputAutocapitalization(.never)
              .autocorrectionDisabled()
              .accessibilityLabel("HEALTH_TOKEN")
          }
          Button(health.hasToken ? "トークンを入れ替える" : "保存して送る") {
            if health.save(token: input) {
              input = ""
              sendAndTell()
            }
          }
          .disabled(input.isEmpty || health.sending)
          if !health.hasToken && !health.message.isEmpty {
            Text(health.message).font(.footnote).foregroundStyle(.red)
          }
        } footer: {
          if let expiry = Self.expiry {
            Text(
              "署名の期限: \(expiry.formatted(date: .long, time: .shortened))。近づくと Mac に通知が出ます。"
            )
          }
        }
      }
      .navigationTitle("ヘルスケア")
      .alert(
        health.failed ? "送信できませんでした" : "送信が完了しました", isPresented: $showsResult
      ) {
        Button("OK") {}
      } message: {
        Text(health.message)
      }
    }
  }

  /// 自分で押したときだけ結果を知らせる。開くたびの自動送信では出さない
  private func sendAndTell() {
    Task {
      await send()
      showsResult = true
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
