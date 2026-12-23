import Foundation

/// The biggest text on a screen: a number or time, and what it's in. "11" "min", "5:34" "PM", or just "Now".
public struct Figure: Hashable, Sendable {
    public let value: String
    public let unit: String?

    /// "4 min" as "4" and "min"; "Due" as it is
    public init(_ text: String) {
        let parts = text.split(separator: " ", maxSplits: 1)
        value = parts.first.map(String.init) ?? ""
        unit = parts.count > 1 ? String(parts[1]) : nil
    }

    /// "11 min", as it's read out
    public var text: String { unit.map { "\(value) \($0)" } ?? value }
}

extension Timing {
    /// How long until then, or the time itself when that's an hour or more off
    public func figure(now: Date) -> Figure {
        let wait = wait(now: now)
        return Figure(wait.minutes < 60 ? wait.text : ChicagoTime.clock(expected))
    }
}

/// The one thing to know about a train: what happens next, where and when.
public struct Headline: Hashable, Sendable {
    /// "Next stop", "Arriving", "Last stop", "Leaves", "Arrived", "Was due", "Scheduled arrival"
    public let label: String
    /// Nil when it's about the whole train: it's canceled
    public let station: StationRef?
    public let figure: Figure
}

extension TrainRun {
    public func headline(now: Date) -> Headline {
        if isCanceled { return Headline(label: "This train", station: nil, figure: Figure("Canceled")) }
        func headline(_ label: String, _ stop: TrainStop, _ figure: Figure) -> Headline {
            Headline(label: label, station: stop.station, figure: figure)
        }
        if let nextStop {
            let figure = nextStop.timing.figure(now: now)
            let label = figure.unit == nil ? "Arriving" : nextStop == terminus ? "Last stop" : "Next stop"
            return headline(label, nextStop, figure)
        }
        switch progress.state {
        case .notStarted:
            return headline("Leaves", origin, origin.timing.figure(now: now))
        case .finished:
            // Without a word from the railroad, that it got there is only the timetable's guess
            let label = terminus.timing.status.isLive ? "Arrived" : "Was due"
            return headline(label, terminus, Figure(ChicagoTime.clock(terminus.timing.expected)))
        case .running, .canceled:
            return headline("Scheduled arrival", terminus, Figure(ChicagoTime.clock(terminus.timing.expected)))
        }
    }

    /// How many of its first stops to fold away, once it's well along: all it has made but the last.
    /// One or two are quicker to read than to open.
    public var foldedStops: Int {
        guard let nextIndex, nextIndex - 1 >= 3 else { return 0 }
        return nextIndex - 1
    }

    /// Nothing more will happen to it: there's nothing to follow
    public var isOver: Bool { isCanceled || progress.state == .finished }
}
