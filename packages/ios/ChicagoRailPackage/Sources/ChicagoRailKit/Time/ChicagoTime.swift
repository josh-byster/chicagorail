import Foundation

/// Metra and the L run on Chicago time, so that's what is shown, whatever the phone is set to.
public enum ChicagoTime {
    public static let timeZone = TimeZone(identifier: "America/Chicago")!

    /// Gregorian, in Chicago, whatever calendar the phone uses
    public static let calendar: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        calendar.locale = Locale(identifier: "en_US_POSIX")
        return calendar
    }()

    /// "5:42 PM"
    public static func clock(_ date: Date) -> String {
        "\(clockDigits(date)) \(period(date))"
    }

    /// "5:42", for where AM or PM is set apart or already clear
    public static func clockDigits(_ date: Date) -> String {
        let time = calendar.dateComponents([.hour, .minute], from: date)
        let hour = (time.hour ?? 0) % 12
        let minute = time.minute ?? 0
        return "\(hour == 0 ? 12 : hour):\(minute < 10 ? "0" : "")\(minute)"
    }

    /// "AM" or "PM"
    public static func period(_ date: Date) -> String {
        hour(date) < 12 ? "AM" : "PM"
    }

    /// "5:29" and "5:35 PM": AM or PM is said once, unless it changes on the way
    public static func ends(_ from: Date, _ to: Date) -> (from: String, to: String) {
        (period(from) == period(to) ? clockDigits(from) : clock(from), clock(to))
    }

    /// 0 to 23
    public static func hour(_ date: Date) -> Int {
        calendar.component(.hour, from: date)
    }
}

/// What time it is. The app asks this rather than `Date()`, so UI tests and previews can stop the clock.
public struct RailClock: Sendable {
    private let read: @Sendable () -> Date

    public init(_ read: @escaping @Sendable () -> Date) {
        self.read = read
    }

    public var now: Date { read() }

    public static let system = RailClock { Date() }

    /// Always the same moment
    public static func fixed(_ date: Date) -> RailClock {
        RailClock { date }
    }
}
