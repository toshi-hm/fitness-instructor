import Foundation
import Security

/// HEALTH_TOKEN をこの iPhone のキーチェーンだけに置く（バックアップや iCloud には出さない）
enum Token {
  private static let item: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "HEALTH_TOKEN",
  ]

  static func load() -> String? {
    var result: AnyObject?
    let query = item.merging([kSecReturnData as String: true]) { $1 }
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
      let data = result as? Data
    else { return nil }
    return String(data: data, encoding: .utf8)
  }

  static func save(_ token: String) throws {
    SecItemDelete(item as CFDictionary)
    let status = SecItemAdd(
      item.merging([
        kSecValueData as String: Data(token.utf8),
        kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
      ]) { $1 } as CFDictionary, nil)
    if status != errSecSuccess { throw SyncError("トークンを保存できませんでした（\(status)）") }
  }
}
