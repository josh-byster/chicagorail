import Foundation

// What VoiceOver reads for a row, as one sentence. On screen the same facts are a badge, a time and a color.

extension RunningStatus {
    /// "4 minutes late". Nil for the timetable's word, which needs no comment.
    var spoken: String? {
        switch self {
        case .scheduled: nil
        case .live: "live"
        case .late(let minutes): "\(Self.minutes(minutes)) late"
        case .early(let minutes): "\(Self.minutes(minutes)) early"
        case .onTime, .canceled, .skipped: label.lowercased()
        }
    }

    private static func minutes(_ count: Int) -> String { count == 1 ? "1 minute" : "\(count) minutes" }
}

extension Wait {
    /// "now", "in 4 minutes" or "in 1 hour 5 minutes"
    public var spoken: String {
        guard !isNow else { return "now" }
        return "in " + Self.spoken(parts)
    }

    /// "1 hour 12 minutes"
    static func spokenDuration(minutes: Int) -> String { spoken(parts(minutes: minutes)) }

    private static func spoken(_ parts: [Part]) -> String {
        parts.map { part in
            let unit = part.unit == "hr" ? "hour" : "minute"
            return "\(part.number) \(unit)\(part.number == "1" ? "" : "s")"
        }.joined(separator: " ")
    }
}

extension Timing {
    /// "scheduled 5:18 PM" when that's not when it comes. On screen there's only the time to go by.
    fileprivate var spokenSchedule: String? { replacedTime.map { "scheduled \(ChicagoTime.clock($0))" } }
}

private func sentence(_ parts: String?...) -> String {
    parts.compactMap(\.self).filter { !$0.isEmpty }.joined(separator: ", ")
}

extension Departure {
    /// "Train 1251 to Aurora, BNSF, 5:40 PM, in 31 minutes, 22 minutes late, scheduled 5:18 PM". Without `now` there's no wait.
    public func spoken(now: Date?) -> String {
        sentence(
            train.number.map { "Train \($0) to \(train.headsign)" } ?? "\(line.name) to \(train.headsign)",
            train.number == nil ? nil : line.badge,
            ChicagoTime.clock(timing.expected),
            timing.isOff ? nil : now.map { timing.wait(now: $0).spoken },
            timing.status.spoken,
            timing.spokenSchedule
        )
    }
}

extension Countdown {
    /// "Blue Line to O'Hare, live, 4 min, then 11, 19 min"
    public var spoken: String {
        sentence("\(line.name) to \(destination)", isLive ? "live" : "scheduled", wait, thenText)
    }
}

extension Trip {
    /// "Train 1265, departs 5:12 PM, in 3 minutes, 2 minutes late, scheduled 5:10 PM, arrives 5:53 PM".
    /// `namesLine`: trains of several lines make the trip, so "Train 2103, MD-N, departs…"
    public func spoken(now: Date?, namesLine: Bool = false) -> String {
        sentence(
            spokenTitle(namesLine: namesLine),
            "departs \(ChicagoTime.clock(departure.expected))",
            trouble == nil ? now.map { departure.wait(now: $0).spoken } : nil,
            status.spoken,
            trouble == nil ? departure.spokenSchedule : nil,
            trouble == nil ? "arrives \(ChicagoTime.clock(arrival.expected))" : nil
        )
    }

    /// Once it has left: "Train 1251, on its way, arrives 5:40 PM, in 31 minutes"
    public func spokenUnderway(now: Date, namesLine: Bool = false) -> String {
        sentence(
            spokenTitle(namesLine: namesLine), "on its way", "arrives \(ChicagoTime.clock(arrival.expected))", arrival.wait(now: now).spoken
        )
    }

    private func spokenTitle(namesLine: Bool) -> String {
        sentence(train.title(on: line), namesLine && train.number != nil ? line.badge : nil)
    }

    /// "Train 1251", or "MD-N 2103" where trains of several lines make the trip; "Blue Line" on the L
    public func title(namesLine: Bool) -> String { namesLine ? train.label(on: line) : train.title(on: line) }
}

extension Vehicle {
    /// "Train 1251 to Aurora, next stop Western Springs in 1 minute, arrives 5:57 PM, 22 minutes late"
    public func spoken(now: Date) -> String {
        sentence(
            "\(title) to \(train.headsign)",
            nextStop.map { stop in
                "next stop \(stop.shortName)" + (nextTiming.map { " \($0.wait(now: now).spoken)" } ?? "")
            },
            "arrives \(ChicagoTime.clock(arrives.expected))",
            status.spoken
        )
    }
}

extension TrainRun {
    /// Its whole run: "Leaves Aurora 5:05 PM, gets to Chicago Union Station 6:17 PM, scheduled 6:20 PM, 1 hour 12 minutes"
    public var spokenRun: String {
        sentence(
            "Leaves \(origin.station.shortName) \(ChicagoTime.clock(journey.start))", origin.timing.spokenSchedule,
            "gets to \(terminus.station.shortName) \(ChicagoTime.clock(journey.end))", terminus.timing.spokenSchedule,
            Wait.spokenDuration(minutes: journey.minutes)
        )
    }

    /// One stop: "Naperville, 5:40 PM, scheduled 5:18 PM, next stop"
    public func spoken(_ index: Int) -> String {
        let stop = stops[index]
        return sentence(
            stop.station.shortName,
            ChicagoTime.clock(stop.timing.expected),
            stop.timing.isOff ? stop.timing.status.spoken : stop.timing.spokenSchedule,
            phase(of: index) == .next ? "next stop" : phase(of: index) == .passed ? "passed" : nil
        )
    }
}
