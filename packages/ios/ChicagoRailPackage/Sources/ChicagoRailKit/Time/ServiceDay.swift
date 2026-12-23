import Foundation

/// A railroad's day, as `YYYY-MM-DD`. A train that runs past midnight still belongs to the day it set out,
/// so a train's day always comes from the API, never from the time it leaves.
public struct ServiceDay: RawRepresentable, Hashable, Comparable, Sendable {
    public let rawValue: String

    /// Nil unless it's a real date
    public init?(rawValue: String) {
        guard let date = Self.noonUTC(rawValue), Self.format(date) == rawValue else { return nil }
        self.rawValue = rawValue
    }

    /// The day it is in Chicago at a moment
    public init(containing date: Date) {
        rawValue = Self.text(ChicagoTime.calendar.dateComponents([.year, .month, .day], from: date))
    }

    public func adding(days: Int) -> ServiceDay {
        guard let date = Self.noonUTC(rawValue) else { return self }
        return ServiceDay(unchecked: Self.format(date.addingTimeInterval(Double(days) * 86_400)))
    }

    /// The day to show: the one that was chosen, or today, also once the chosen one is over. A screen can stay open
    /// overnight.
    public static func showing(_ chosen: ServiceDay?, now: Date) -> ServiceDay {
        max(chosen ?? ServiceDay(containing: now), ServiceDay(containing: now))
    }

    /// Noon that day in Chicago, for a `DatePicker`. Give the picker `.environment(\.timeZone, ChicagoTime.timeZone)`
    /// and read its choice back with `ServiceDay(containing:)`.
    public var noon: Date {
        var parts = Self.parts(rawValue) ?? DateComponents()
        parts.hour = 12
        return ChicagoTime.calendar.date(from: parts) ?? .distantPast
    }

    /// "Today", "Tomorrow" or "Tuesday, September 8"
    public func label(now: Date) -> String {
        relativeLabel(now: now) ?? formatted("EEEE, MMMM d")
    }

    /// "Today", "Tomorrow" or "Sep 8"
    public func shortLabel(now: Date) -> String {
        relativeLabel(now: now) ?? formatted("MMM d")
    }

    /// "Today" or "Thursday, December 24": which day it is that's shown, where "Tomorrow" would leave it to be worked out
    public func dateLabel(now: Date) -> String {
        self == ServiceDay(containing: now) ? "Today" : formatted("EEEE, MMMM d")
    }

    /// "Today" or "Thu, Dec 24"
    public func shortDateLabel(now: Date) -> String {
        self == ServiceDay(containing: now) ? "Today" : formatted("EEE, MMM d")
    }

    public static func < (a: ServiceDay, b: ServiceDay) -> Bool {
        a.rawValue < b.rawValue
    }

    private init(unchecked rawValue: String) {
        self.rawValue = rawValue
    }

    private func relativeLabel(now: Date) -> String? {
        let today = ServiceDay(containing: now)
        if self == today { return "Today" }
        return self == today.adding(days: 1) ? "Tomorrow" : nil
    }

    private func formatted(_ format: String) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = ChicagoTime.calendar
        formatter.timeZone = ChicagoTime.timeZone
        formatter.dateFormat = format
        return formatter.string(from: noon)
    }

    // Counting days is done in UTC, where every one of them has 24 hours

    private static let utc: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        return calendar
    }()

    private static func parts(_ text: String) -> DateComponents? {
        let numbers = text.split(separator: "-", omittingEmptySubsequences: false).map { Int($0) }
        guard numbers.count == 3, let year = numbers[0], let month = numbers[1], let day = numbers[2] else { return nil }
        return DateComponents(year: year, month: month, day: day)
    }

    private static func noonUTC(_ text: String) -> Date? {
        guard var parts = parts(text) else { return nil }
        parts.hour = 12
        return utc.date(from: parts)
    }

    private static func format(_ date: Date) -> String {
        text(utc.dateComponents([.year, .month, .day], from: date))
    }

    private static func text(_ day: DateComponents) -> String {
        func padded(_ number: Int?, _ width: Int) -> String {
            let digits = String(number ?? 0)
            return String(repeating: "0", count: max(0, width - digits.count)) + digits
        }
        return "\(padded(day.year, 4))-\(padded(day.month, 2))-\(padded(day.day, 2))"
    }
}

extension ServiceDay: Codable {
    public init(from decoder: any Decoder) throws {
        let container = try decoder.singleValueContainer()
        let text = try container.decode(String.self)
        guard let day = ServiceDay(rawValue: text) else {
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not a date: \(text)")
        }
        self = day
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(rawValue)
    }
}
