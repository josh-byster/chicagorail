import Foundation

/// When a train is at a stop, and how it's running there.
///
/// Built once from what the API says, so every screen follows the same rules. On the L that means a time is
/// either live or scheduled, never late: which trip a train is making is worked out from where it is, so when
/// it's coming is known and how far off its timetable it is isn't.
public struct Timing: Hashable, Codable, Sendable {
    /// By the timetable. For a live L train this is the same as `expected`.
    public let scheduled: Date
    /// The time to plan around, and to show
    public let expected: Date
    public let status: RunningStatus

    public init(scheduled: Date, expected: Date? = nil, status: RunningStatus = .scheduled) {
        self.scheduled = scheduled
        self.expected = expected ?? scheduled
        self.status = status
    }

    /// The timetable's time when it's a minute or more off, to show struck through beside `expected`
    public var replacedTime: Date? {
        abs(expected.timeIntervalSince(scheduled)) >= 60 ? scheduled : nil
    }

    /// The train won't be there: it's canceled or not stopping
    public var isOff: Bool { status == .canceled || status == .skipped }

    public func wait(now: Date) -> Wait { Wait(until: expected, now: now) }

    /// A train is worth showing until a minute after it's due
    public func hasGone(now: Date) -> Bool { expected <= now.addingTimeInterval(-60) }
}

public enum RunningStatus: Hashable, Codable, Sendable {
    /// No live word: this is the timetable
    case scheduled
    /// An L train, timed from where it really is
    case live
    /// Within a minute
    case onTime
    case late(minutes: Int)
    case early(minutes: Int)
    case canceled
    /// Running, but not stopping here
    case skipped

    /// "Scheduled", "Live", "On time", "4 min late", "Canceled", "Not stopping"
    public var label: String {
        switch self {
        case .scheduled: "Scheduled"
        case .live: "Live"
        case .onTime: "On time"
        case .late(let minutes): "\(minutes) min late"
        case .early(let minutes): "\(minutes) min early"
        case .canceled: "Canceled"
        case .skipped: "Not stopping"
        }
    }

    /// Which color it's in
    public var tone: Tone {
        switch self {
        case .scheduled: .neutral
        case .live, .onTime, .early: .good
        case .late: .warning
        case .canceled, .skipped: .bad
        }
    }

    public enum Tone: Sendable {
        /// No color
        case neutral
        /// Green
        case good
        /// Amber
        case warning
        /// Red
        case bad
    }

    /// From live word of the train, rather than its timetable
    public var isLive: Bool { self != .scheduled }

    public var isLate: Bool {
        if case .late = self { true } else { false }
    }

    /// Worth saying on a crowded board, where a train running as planned needs no comment
    public var isNews: Bool {
        switch self {
        case .late, .early, .canceled, .skipped: true
        case .scheduled, .live, .onTime: false
        }
    }
}

/// `Realtime` in the API
struct WireRealtime: Decodable {
    let state: State
    let delaySeconds: Int?
    let predicted: Date?

    enum State: String, LenientEnum {
        case scheduled, late, early, canceled, skipped
        case onTime = "on_time"
        /// Something this version doesn't know about: go by the timetable
        static let unrecognized = State.scheduled
    }

    enum CodingKeys: String, CodingKey, CaseIterable {
        case state
        case delaySeconds = "delay_seconds"
        case predicted
    }
}

/// `TimedCall` in the API, and the times inside its `TripCall`
struct WireCall: Decodable {
    let scheduled: Date
    let realtime: WireRealtime

    enum CodingKeys: String, CodingKey, CaseIterable {
        case scheduled, realtime
    }

    /// The difference between the two times as clocks show them, without seconds: 5:16 and 5:13:50, shown as 5:13, are
    /// 3 minutes apart and not the 2 that the seconds round to
    private var minutesOff: Int {
        guard let predicted = realtime.predicted else {
            // An unknown delay is as good as none
            return max(1, Int((Double(abs(realtime.delaySeconds ?? 0)) / 60).rounded()))
        }
        func minute(_ date: Date) -> Int { Int((date.timeIntervalSince1970 / 60).rounded(.down)) }
        return max(1, abs(minute(predicted) - minute(scheduled)))
    }

    func timing(on line: Line) -> Timing {
        let minutes = minutesOff
        switch realtime.state {
        case .canceled:
            return Timing(scheduled: scheduled, status: .canceled)
        case .skipped:
            return Timing(scheduled: scheduled, status: .skipped)
        case .scheduled, .onTime, .late, .early:
            break
        }
        if line.isL {
            return realtime.predicted.map { Timing(scheduled: $0, status: .live) } ?? Timing(scheduled: scheduled)
        }
        switch realtime.state {
        case .onTime:
            return Timing(scheduled: scheduled, expected: realtime.predicted, status: .onTime)
        case .late:
            return Timing(scheduled: scheduled, expected: realtime.predicted, status: .late(minutes: minutes))
        case .early:
            return Timing(scheduled: scheduled, expected: realtime.predicted, status: .early(minutes: minutes))
        case .scheduled, .canceled, .skipped:
            return Timing(scheduled: scheduled)
        }
    }
}
