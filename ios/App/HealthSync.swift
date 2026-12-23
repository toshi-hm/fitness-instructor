import Foundation
import HealthKit

struct SyncError: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

enum HealthSync {
  private static let store = HKHealthStore()
  private static let steps = HKQuantityType(.stepCount)
  private static let active = HKQuantityType(.activeEnergyBurned)
  private static let weight = HKQuantityType(.bodyMass)
  private static let bodyFat = HKQuantityType(.bodyFatPercentage)
  private static let bmi = HKQuantityType(.bodyMassIndex)
  private static let leanMass = HKQuantityType(.leanBodyMass)
  private static let heartRate = HKQuantityType(.heartRate)
  private static let basal = HKQuantityType(.basalEnergyBurned)
  private static let sleep = HKCategoryType(.sleepAnalysis)

  static func authorize() async throws {
    try await store.requestAuthorization(toShare: [], read: [
      steps, active, weight, bodyFat, bmi, leanMass, heartRate, basal, sleep,
    ])
  }

  /// ヘルスケアの画面と同じ計算。iPhone と Watch で重なった分は HealthKit が除く
  private static func totals(
    _ type: HKQuantityType, _ unit: HKUnit, from: Date, to: Date
  ) async throws -> [(day: Date, value: Double)] {
    let query = HKStatisticsCollectionQueryDescriptor(
      predicate: .quantitySample(
        type: type, predicate: HKQuery.predicateForSamples(withStart: from, end: to)),
      options: .cumulativeSum,
      anchorDate: from,
      intervalComponents: DateComponents(day: 1))
    return try await query.result(for: store).statistics().compactMap { day in
      day.sumQuantity().map { (day.startDate, $0.doubleValue(for: unit)) }
    }
  }

  /// 体重計などで測った 1 回ごとの値
  private static func samples(
    _ type: HKQuantityType, _ unit: HKUnit, from: Date, to: Date, sources: Set<HKSource>? = nil
  ) async throws -> [(time: Date, value: Double)] {
    var conditions = [HKQuery.predicateForSamples(withStart: from, end: to)]
    if let sources { conditions.append(HKQuery.predicateForObjects(from: sources)) }
    return try await HKSampleQueryDescriptor(
      predicates: [
        .quantitySample(
          type: type, predicate: NSCompoundPredicate(andPredicateWithSubpredicates: conditions))
      ],
      sortDescriptors: [SortDescriptor(\.startDate)]
    ).result(for: store).map { ($0.startDate, $0.quantity.doubleValue(for: unit)) }
  }

  /// 体脂肪率を書き込んだアプリ。心拍数と基礎代謝は Watch も記録するので、体重計の分だけを選ぶのに使う
  private static func scales(from: Date, to: Date) async throws -> Set<HKSource> {
    let measured = try await HKSampleQueryDescriptor(
      predicates: [
        .quantitySample(
          type: bodyFat, predicate: HKQuery.predicateForSamples(withStart: from, end: to))
      ],
      sortDescriptors: []
    ).result(for: store)
    return Set(measured.map(\.sourceRevision.source))
  }

  static func dailySteps(days: Int) async throws -> [(day: Date, value: Double)] {
    let now = Date.now
    return try await totals(steps, .count(), from: firstDay(days, before: now), to: now)
  }

  private static func firstDay(_ days: Int, before now: Date) -> Date {
    let calendar = Calendar.current
    return calendar.date(byAdding: .day, value: 1 - days, to: calendar.startOfDay(for: now))!
  }

  /// 直近の分を読み、まとめて送る。何度送っても、その日の値を置き換えるだけ
  static func send() async throws -> String {
    guard let token = Token.load() else { throw SyncError("HEALTH_TOKEN を保存してください") }
    guard let host = Bundle.main.object(forInfoDictionaryKey: "APIHost") as? String,
      !host.isEmpty, let url = URL(string: "https://\(host)/api/healthkit")
    else { throw SyncError("Local.xcconfig に API_HOST を書いて、入れ直してください") }

    let now = Date.now
    let from = firstDay(Payload.length, before: now)
    // 睡眠は前日 18 時から数える
    let night = from.addingTimeInterval(-6 * 3600)
    let asleep = HKCategoryValueSleepAnalysis.predicateForSamples(
      equalTo: HKCategoryValueSleepAnalysis.allAsleepValues)
    let sleeps = try await HKSampleQueryDescriptor(
      predicates: [
        .categorySample(
          type: sleep,
          predicate: NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForSamples(withStart: night, end: now), asleep,
          ]))
      ],
      sortDescriptors: [SortDescriptor(\.startDate)]
    ).result(for: store)

    let scales = try await scales(from: from, to: now)
    let payload = Payload(
      today: now,
      steps: try await totals(steps, .count(), from: from, to: now),
      active: try await totals(active, .kilocalorie(), from: from, to: now),
      weights: try await samples(weight, .gramUnit(with: .kilo), from: from, to: now),
      // HealthKit の 100% は 1.0
      bodyFat: try await samples(bodyFat, .percent(), from: from, to: now)
        .map { ($0.time, $0.value * 100) },
      bmi: try await samples(bmi, .count(), from: from, to: now),
      leanMass: try await samples(leanMass, .gramUnit(with: .kilo), from: from, to: now),
      heartRate: scales.isEmpty
        ? []
        : try await samples(
          heartRate, .count().unitDivided(by: .minute()), from: from, to: now, sources: scales),
      // 1 日分の値だけを使う。途中までの消費を基礎代謝と取り違えない
      bmr: scales.isEmpty
        ? []
        : try await samples(basal, .kilocalorie(), from: from, to: now, sources: scales)
          .filter { $0.value >= 300 },
      sleep: sleeps.map { ($0.startDate, $0.endDate) })

    var request = URLRequest(url: url, timeoutInterval: 25)
    request.httpMethod = "POST"
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try JSONEncoder().encode(payload)
    let (data, response) = try await URLSession.shared.data(for: request)
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    let reply = try? JSONDecoder().decode(Reply.self, from: data)
    if status == 401 { throw SyncError("HEALTH_TOKEN が違います") }
    guard status == 200, let message = reply?.message else {
      throw SyncError("送れませんでした（\(status)）\(reply?.error ?? "")")
    }
    return message
  }

  private struct Reply: Decodable {
    let message: String?
    let error: String?
  }
}
