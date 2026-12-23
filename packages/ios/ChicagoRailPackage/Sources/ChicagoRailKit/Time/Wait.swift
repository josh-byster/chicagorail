import Foundation

/// How long until something, in whole minutes, as riders say it.
public struct Wait: Hashable, Sendable {
    /// Whole minutes left; 0 once it's under a minute away or has passed
    public let minutes: Int
    private let target: Date

    public init(until date: Date, now: Date) {
        minutes = max(0, Int((date.timeIntervalSince(now) / 60).rounded(.down)))
        target = date
    }

    public var isNow: Bool { minutes == 0 }

    /// "Now", "4 min" or "1 hr 5 min"
    public var text: String { isNow ? "Now" : Self.duration(minutes: minutes) }

    /// "Now", "in 4 min" or "in 1 hr 5 min"
    public var phrase: String { isNow ? "Now" : "in \(text)" }

    /// The same as numbers with their units, to set the numbers large: 4 "min". Empty when it's now.
    public var parts: [Part] { isNow ? [] : Self.parts(minutes: minutes) }

    /// When `text` next changes; nil once it's "Now"
    public var changesAt: Date? {
        // At exactly this many minutes left it still reads the same; just after, it doesn't
        isNow ? nil : target.addingTimeInterval(-Double(minutes) * 60 + 0.001)
    }

    /// "38 min", "1 hr" or "1 hr 12 min"
    public static func duration(minutes: Int) -> String {
        parts(minutes: minutes).map { "\($0.number) \($0.unit)" }.joined(separator: " ")
    }

    public struct Part: Hashable, Sendable {
        public let number: String
        /// "min" or "hr"
        public let unit: String
    }

    private static func parts(minutes: Int) -> [Part] {
        let hours = minutes / 60
        let rest = minutes % 60
        return (hours > 0 ? [Part(number: "\(hours)", unit: "hr")] : [])
            + (hours == 0 || rest > 0 ? [Part(number: "\(rest)", unit: "min")] : [])
    }
}
