import Foundation

/// Worker の POST /api/healthkit に送る値。値と日時は同じ件数の改行区切り（README「iPhone のヘルスケア」）
struct Payload: Encodable {
  /// 今日を含めて送る日数
  static let length = 30

  let date: String
  /// Worker は検索範囲の端の 2 日を除いて保存する。ここでは全日そろっているので、その分を足す
  let days = Payload.length + 1
  let steps: String
  let steps_date: String
  let active_kcal: String
  let active_date: String
  let weight_kg: String
  let weight_date: String
  let body_fat_pct: String
  let body_fat_date: String
  let bmi: String
  let bmi_date: String
  let lean_mass_kg: String
  let lean_mass_date: String
  let heart_rate: String
  let heart_rate_date: String
  let sleep_start: String
  let sleep_end: String
  let sleep_value: String
  let workouts: [Workout]

  struct Workout: Encodable {
    let id: UUID
    let type: String
    let start: String
    let minutes: Double
    let distance_km: Double?
    let kcal: Double?
  }
  typealias Source = (
    id: UUID, type: String, start: Date, minutes: Double, km: Double?, kcal: Double?
  )

  init(
    today: Date,
    steps: [(day: Date, value: Double)],
    active: [(day: Date, value: Double)],
    weights: [(time: Date, value: Double)],
    bodyFat: [(time: Date, value: Double)],
    bmi: [(time: Date, value: Double)],
    leanMass: [(time: Date, value: Double)],
    heartRate: [(time: Date, value: Double)],
    sleep: [(start: Date, end: Date)],
    workouts: [Source],
    timeZone: TimeZone = .current
  ) {
    // 端末が和暦でも西暦で送る
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    func dayText(_ day: Date) -> String {
      let c = calendar.dateComponents([.year, .month, .day], from: day)
      return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
    // Worker は日本時間で日を決める。海外でも iPhone の日付のまま届くよう、現地の時刻を日本時間として送る
    func noon(_ day: Date) -> String { "\(dayText(day))T12:00:00+09:00" }
    func join(_ lines: [String]) -> String { lines.joined(separator: "\n") }
    func time(_ date: Date) -> String {
      let c = calendar.dateComponents([.hour, .minute, .second], from: date)
      return dayText(date)
        + String(format: "T%02d:%02d:%02d+09:00", c.hour!, c.minute!, c.second!)
    }

    date = dayText(today)
    self.steps = join(steps.map { String(Int($0.value.rounded())) })
    steps_date = join(steps.map { noon($0.day) })
    active_kcal = join(active.map { String(Int($0.value.rounded())) })
    active_date = join(active.map { noon($0.day) })
    weight_kg = join(weights.map { String(format: "%.2f", $0.value) })
    weight_date = join(weights.map { time($0.time) })
    body_fat_pct = join(bodyFat.map { String(format: "%.1f", $0.value) })
    body_fat_date = join(bodyFat.map { time($0.time) })
    self.bmi = join(bmi.map { String(format: "%.1f", $0.value) })
    bmi_date = join(bmi.map { time($0.time) })
    lean_mass_kg = join(leanMass.map { String(format: "%.2f", $0.value) })
    lean_mass_date = join(leanMass.map { time($0.time) })
    heart_rate = join(heartRate.map { String(Int($0.value.rounded())) })
    heart_rate_date = join(heartRate.map { time($0.time) })
    sleep_start = join(sleep.map { time($0.start) })
    sleep_end = join(sleep.map { time($0.end) })
    sleep_value = join(sleep.map { _ in "asleep" })
    self.workouts = workouts.map {
      Workout(
        id: $0.id, type: $0.type, start: time($0.start), minutes: $0.minutes,
        distance_km: $0.km, kcal: $0.kcal)
    }
  }
}
