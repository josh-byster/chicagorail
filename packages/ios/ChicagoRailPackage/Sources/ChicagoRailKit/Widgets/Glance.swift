import Foundation

/// What a widget is about.
public enum GlancePlace: Codable, Hashable, Sendable {
    /// With a direction, only the trains going that way. The L has none, so there it changes nothing.
    case station(GlanceStation, direction: Direction? = nil)
    case trip(from: GlanceStation, to: GlanceStation)

    /// Where a tap goes
    public var link: RailLink {
        switch self {
        case .station(let station, _): .station(station.id)
        case .trip(let from, let to): .trip(from: from.id, to: to.id)
        }
    }
}

/// A station picked in a widget's settings.
public struct GlanceStation: StationNamed, Codable, Hashable, Identifiable {
    public let id: String
    public let name: String

    public init(id: String, name: String) {
        self.id = id
        self.name = name
    }

    public init(_ station: some StationNamed) {
        self.init(id: station.id, name: station.name)
    }
}

extension Station {
    /// Offered first in a widget's settings: the ones someone looked at lately, then the busiest.
    ///
    /// `recents`: the ids the app keeps under `recentsKey` in its group's defaults
    public static func suggested(recents: [String]) -> [Station] {
        let ids = recents + busiest
        let all = Dictionary(bundled.map { ($0.id, $0) }) { first, _ in first }
        var seen: Set<String> = []
        return ids.filter { seen.insert($0).inserted }.compactMap { all[$0] }
    }

    public static let recentsKey = "recentStations"
    /// Metra's downtown terminals, then the Loop's busiest and the airports
    private static let busiest = ["CUS", "OTC", "LSS", "MILLENNIUM", "40380", "40890", "40930"]
}

/// A line, where its badge and color are all that's needed.
public struct LineBadge: Codable, Hashable, Sendable {
    public let id: String
    /// "BNSF", "Red"
    public let text: String
    public let color: LineColor

    public init(_ line: Line) {
        id = line.id
        text = line.badge
        color = line.color
    }
}

/// Written as its hex digits
extension LineColor: Codable {
    public init(from decoder: any Decoder) throws {
        self = LineColor(hex: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(hex)
    }
}

/// A train on a widget.
public struct GlanceTrain: Codable, Hashable, Sendable, Identifiable {
    public let run: RunID
    let stopSequence: Int
    public let line: LineBadge
    public let isL: Bool
    /// Where it says it's going
    public let destination: String
    public let direction: Direction?
    /// Which way along its line, for the L
    let directionID: Int?
    /// Where the rider gets on. Off when they can't take it, even if the trouble is where they'd get off.
    public let timing: Timing
    /// Where they get off, on a trip
    public let arrival: Timing?

    public var id: Departure.ID { Departure.ID(run: run, stopSequence: stopSequence) }

    public init(_ departure: Departure) {
        run = departure.run
        stopSequence = departure.stopSequence
        line = LineBadge(departure.line)
        isL = departure.line.isL
        destination = departure.train.headsign
        direction = departure.train.direction
        directionID = departure.train.directionID
        timing = departure.timing
        arrival = nil
    }

    public init(_ trip: Trip) {
        run = trip.run
        stopSequence = trip.id.stopSequence
        line = LineBadge(trip.line)
        isL = trip.line.isL
        destination = trip.train.headsign
        direction = trip.train.direction
        directionID = trip.train.directionID
        timing = Timing(scheduled: trip.departure.scheduled, expected: trip.departure.expected, status: trip.status)
        arrival = trip.arrival
    }

    init(
        run: RunID, stopSequence: Int, line: LineBadge, isL: Bool, destination: String, direction: Direction?,
        directionID: Int? = nil, timing: Timing, arrival: Timing?
    ) {
        self.run = run
        self.stopSequence = stopSequence
        self.line = line
        self.isL = isL
        self.destination = destination
        self.direction = direction
        self.directionID = directionID
        self.timing = timing
        self.arrival = arrival
    }

    /// Live word that nobody has renewed for an hour says little. What's left is the timetable, and on the L, whose
    /// live times have no timetable beside them, nothing.
    func withoutLiveWord() -> GlanceTrain? {
        guard timing.status.isLive, !timing.isOff else { return self }
        return isL ? nil : GlanceTrain(
            run: run, stopSequence: stopSequence, line: line, isL: isL, destination: destination, direction: direction,
            directionID: directionID, timing: Timing(scheduled: timing.scheduled), arrival: arrival.map { Timing(scheduled: $0.scheduled) }
        )
    }

    /// As on the website: a Metra train stays a minute after it's due, an L countdown ends when it's due
    func hasGone(now: Date) -> Bool { isL ? timing.expected < now : timing.hasGone(now: now) }
}

/// An answer from the API, cut down to what widgets show: small enough to keep, so there's something true to show
/// when the next refresh fails.
public struct Glance: Codable, Hashable, Sendable {
    public let place: GlancePlace
    /// In the order they're expected
    public let trains: [GlanceTrain]
    public let isLive: Bool
    public let generatedAt: Date
    /// There are more trains after these than the answer had room for
    let isCut: Bool

    public init(place: GlancePlace, trains: [GlanceTrain], isLive: Bool, generatedAt: Date, isCut: Bool = false) {
        self.isCut = isCut
        self.place = place
        self.trains = trains
        self.isLive = isLive
        self.generatedAt = generatedAt
    }

    /// What to show at a moment, by this answer.
    ///
    /// `settled`: for a moment that may be on screen long after it was made, so only clock times, no waits.
    public func moment(at now: Date, showing choice: GlanceChoice, settled: Bool = false) -> GlanceMoment {
        let age = now.timeIntervalSince(generatedAt)
        let known = age < Self.liveWordLasts ? trains : trains.compactMap { $0.withoutLiveWord() }
        let coming = known.filter { !$0.hasGone(now: now) }
        let isFresh = age < Self.freshFor && !settled
        func row(_ train: GlanceTrain, then: [GlanceTrain] = []) -> GlanceRow {
            GlanceRow(train, then: then, now: now, isFresh: isFresh, settled: settled)
        }

        var missed: GlanceRow?
        let rows: [GlanceRow]
        switch (choice, place) {
        case (.board(let count), .station(let station, _)) where station.isL,
             (.running(let count), .station(let station, _)) where station.isL:
            rows = Self.countdowns(coming, count, now: now).map { row($0[0], then: Array($0[1...])) }
        case (.board(let count), _):
            rows = coming.prefix(count).map { row($0) }
        case (.running(let count), .station):
            rows = Self.oneEachWay(coming.filter { !$0.timing.isOff }, count).map { row($0) }
        case (.running(let count), .trip):
            rows = coming.filter { !$0.timing.isOff }.prefix(count).map { row($0) }
            missed = coming.first.flatMap { $0.timing.isOff ? row($0) : nil }
        }
        return GlanceMoment(
            rows: rows, missed: missed,
            freshness: !isLive ? .scheduled : isFresh ? .live : .asOf(generatedAt)
        )
    }

    /// As its board has them: each line and place it goes to, by its next train. The soonest, when not all fit.
    private static func countdowns(_ coming: [GlanceTrain], _ count: Int, now: Date) -> [[GlanceTrain]] {
        let rows = Countdown.worthShowing(coming.filter { !$0.timing.isOff }, now: now) {
            ($0.line.id, $0.destination, $0.directionID, $0.timing)
        }
        return rows
            .sorted {
                ($0.value[0].timing.expected, $0.key.lineID, $0.key.destination)
                    < ($1.value[0].timing.expected, $1.key.lineID, $1.key.destination)
            }
            .prefix(count)
            .sorted { ($0.key.lineID, $0.key.destination) < ($1.key.lineID, $1.key.destination) }
            .map(\.value)
    }

    /// The next train each way where trains go both ways, else the next few
    private static func oneEachWay(_ running: [GlanceTrain], _ count: Int) -> [GlanceTrain] {
        let ways = Direction.allCases.compactMap { way in running.first { $0.direction == way } }
        let chosen = ways.count == 2 && count >= 2 ? ways : Array(running.prefix(count))
        return chosen.sorted { $0.timing.expected < $1.timing.expected }
    }

    /// After this, a train may have moved in ways nobody has said: "Live" becomes "As of 5:09 PM"
    static let freshFor: TimeInterval = 5 * 60
    static let liveWordLasts: TimeInterval = 60 * 60
}

/// Which trains a widget has room for.
public enum GlanceChoice: Hashable, Sendable {
    /// A list of what's coming, canceled trains among them; at an L station one row per line and destination
    case board(Int)
    /// Only trains that can be taken, one each way at a Metra station where they go both ways
    case running(Int)
}

/// What a widget shows until something in it changes.
public struct GlanceMoment: Hashable, Sendable {
    public let rows: [GlanceRow]
    /// On a trip, a train that would have come first but can't be taken
    public let missed: GlanceRow?
    public let freshness: Freshness

    public enum Freshness: Hashable, Sendable {
        case live, scheduled
        /// Live when it was fetched
        case asOf(Date)

        /// "Live", "Scheduled", "As of 5:09 PM"
        public var label: String {
            switch self {
            case .live: "Live"
            case .scheduled: "Scheduled"
            case .asOf(let date): "As of \(ChicagoTime.clock(date))"
            }
        }
    }
}

/// One train, or one L countdown, as it reads at a moment.
public struct GlanceRow: Hashable, Sendable, Identifiable {
    public let train: GlanceTrain
    public let wait: GlanceWait
    /// "then 11, 19 min" on the L
    public let then: String?
    /// Counted from where an L train is, a moment ago
    public let isLiveNow: Bool
    /// "5:14 PM", or "Tomorrow 5:02 AM"
    public let clock: String

    public var id: Departure.ID { train.id }

    /// How it's running, where there's something to say: an L train has its dot instead
    public var status: RunningStatus? { train.isL && !train.timing.isOff ? nil : train.timing.status }

    /// Further off than this, a clock time says more than a wait
    static let soonMinutes = 60

    init(_ train: GlanceTrain, then: [GlanceTrain], now: Date, isFresh: Bool, settled: Bool) {
        func minutes(_ train: GlanceTrain) -> Int { train.timing.wait(now: now).minutes }
        let date = train.timing.expected
        let day = ServiceDay(containing: date)
        let label = day == ServiceDay(containing: now) ? nil : day.shortLabel(now: now)
        self.train = train
        clock = [label, ChicagoTime.clock(date)].compactMap(\.self).joined(separator: " ")
        wait = settled || train.timing.isOff || minutes(train) > Self.soonMinutes
            ? .clock(ChicagoTime.clockDigits(date), period: ChicagoTime.period(date), day: label)
            : minutes(train) == 0 ? .now(train.isL ? "Due" : "Now")
            : .minutes(minutes(train))
        let soon = settled ? [] : then.prefix(2).map(minutes).filter { $0 <= Self.soonMinutes }
        self.then = soon.isEmpty ? nil : "then \(soon.map(String.init).joined(separator: ", ")) min"
        isLiveNow = isFresh && train.timing.status == .live
    }
}

/// The largest thing on a widget.
public enum GlanceWait: Hashable, Sendable {
    /// "Now", or "Due" on the L
    case now(String)
    /// Up to an hour
    case minutes(Int)
    /// When a wait wouldn't help. `day` unless it's today.
    case clock(String, period: String, day: String?)

    /// "Now", "4 min", "5:14 PM"
    public var text: String {
        switch self {
        case .now(let word): word
        case .minutes(let minutes): "\(minutes) min"
        case .clock(let digits, let period, _): "\(digits) \(period)"
        }
    }

    /// In a sentence: "now", "in 4 min", "at 5:14 PM"
    public var phrase: String {
        switch self {
        case .now(let word): word.lowercased()
        case .minutes: "in \(text)"
        case .clock(_, _, let day): (day.map { "\($0.lowercased()) " } ?? "") + "at \(text)"
        }
    }
}
