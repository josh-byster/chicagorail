import Foundation

/// Where the last answers are kept, so there's something to show at once, or without a connection
public protocol AnswerCache: Sendable {
    func data(forKey key: String) -> Data?
    func set(_ data: Data, forKey key: String)
}

/// Files the system may clear when space is short
public struct AnswerFiles: AnswerCache {
    private let folder: URL

    /// `folder`: one of its own within the caches
    public init(folder: String? = nil) {
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        self.folder = folder.map { caches.appending(path: $0) } ?? caches
        if folder != nil { try? FileManager.default.createDirectory(at: self.folder, withIntermediateDirectories: true) }
    }

    private func file(_ key: String) -> URL { folder.appending(path: "\(key).json") }

    public func data(forKey key: String) -> Data? { try? Data(contentsOf: file(key)) }
    public func set(_ data: Data, forKey key: String) { try? data.write(to: file(key), options: .atomic) }

    /// Forgets what hasn't been asked for in a while, so they don't pile up
    public func removeOlder(than age: TimeInterval) {
        let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey])
        for file in files ?? [] {
            let changed = try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
            if let changed, changed.timeIntervalSinceNow < -age { try? FileManager.default.removeItem(at: file) }
        }
    }
}
