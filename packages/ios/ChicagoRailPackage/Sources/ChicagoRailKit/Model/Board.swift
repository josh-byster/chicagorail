import Foundation

/// The trains a rider can catch at a station.
public struct Board: LiveAnswer, Hashable {
    public let station: Station
    /// In the order they're expected
    public let departures: [Departure]
    /// About its lines
    public let alerts: [ServiceAlert]
    public let isLive: Bool
    public let generatedAt: Date

    /// The lines with a train on it, in the order they come
    public var lines: [Line] { distinct(departures.map(\.line)) }

    /// Trains that haven't gone, one line's or one way's if asked. Canceled ones stay: riders need to know.
    public func upcoming(now: Date, lineID: String? = nil, direction: Direction? = nil) -> [Departure] {
        departures.filter { departure in
            !departure.timing.hasGone(now: now)
                && (lineID == nil || departure.line.id == lineID)
                && (direction == nil || departure.train.direction == direction)
        }
    }

    /// Trains go both ways, as at most Metra stations outside downtown: show one way at a time
    public func goesBothWays(now: Date, lineID: String? = nil) -> Bool {
        let ways = Set(upcoming(now: now, lineID: lineID).compactMap(\.train.direction))
        return ways.count == 2
    }

    /// An L station's board: where each line goes, and how long until its next few trains.
    /// By line and place, so rows stay put as trains go by.
    public func countdowns(now: Date, lineID: String? = nil) -> [Countdown] {
        let coming = departures.filter { departure in
            !departure.timing.isOff && departure.timing.expected >= now && (lineID == nil || departure.line.id == lineID)
        }
        return Countdown.worthShowing(coming, now: now) { ($0.line.id, $0.train.headsign, $0.train.directionID, $0.timing) }
            .map { id, departures in Countdown(id: id, departures: departures, now: now) }
            .sorted { ($0.id.lineID, $0.id.destination) < ($1.id.lineID, $1.id.destination) }
    }
}

func distinct(_ lines: [Line]) -> [Line] {
    var seen: Set<String> = []
    return lines.filter { seen.insert($0.id).inserted }
}

extension Board: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case station = "stop"
        case departures = "events"
        case alerts
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        station = try values.decode(Station.self, forKey: .station)
        departures = try values.decode([Departure].self, forKey: .departures)
        alerts = try values.decodeIfPresent([ServiceAlert].self, forKey: .alerts) ?? []
        (isLive, generatedAt) = try WireAnswer(from: decoder).values
    }
}

/// One train at a station.
public struct Departure: Hashable, Sendable, Identifiable {
    public let train: Train
    public let line: Line
    public let day: ServiceDay
    public let timing: Timing
    /// Where along its run this stop falls
    public let stopSequence: Int
    /// About this train: that it isn't running its whole route is often only said here
    public let alerts: [ServiceAlert]

    /// The train to open
    public var run: RunID { RunID(tripID: train.tripID, day: day) }

    /// An L train can call twice, on its way to the Loop and back, so which call is part of it
    public var id: ID { ID(run: run, stopSequence: stopSequence) }

    /// Under where it goes, with what's not beside it already: "5:40 PM" by the wait, "in 1 hr 9 min" by the time, and
    /// which train on another day. `namesLine`: the station has several.
    public func details(now: Date?, namesLine: Bool) -> String {
        guard let now else { return train.label(on: line) }
        let wait = timing.wait(now: now)
        let when = timing.isOff ? nil : wait.minutes < 60 ? ChicagoTime.clock(timing.expected) : wait.phrase
        return [namesLine ? line.badge : nil, when].compactMap(\.self).joined(separator: " · ")
    }

    public struct ID: Hashable, Sendable {
        public let run: RunID
        public let stopSequence: Int
    }
}

extension Departure: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case train = "trip"
        case line = "route"
        case day = "service_date"
        case stopSequence = "stop_sequence"
        case alerts
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        train = try values.decode(Train.self, forKey: .train)
        line = try values.decode(Line.self, forKey: .line)
        day = try values.decode(ServiceDay.self, forKey: .day)
        stopSequence = try values.decode(Int.self, forKey: .stopSequence)
        alerts = try values.decodeIfPresent([ServiceAlert].self, forKey: .alerts) ?? []
        timing = try WireCall(from: decoder).timing(on: line)
    }
}

/// One line to one place from an L station, counting down.
public struct Countdown: Hashable, Identifiable, Sendable {
    public let id: ID
    public let next: Departure
    /// Up to two after it, when they're within the hour
    public let then: [Departure]
    /// "Due", "4 min", or the time ("10:00 PM") when it's an hour or more off
    public let wait: String
    /// "then 11, 19 min", or nil when none is soon
    public let thenText: String?

    public var line: Line { next.line }
    public var destination: String { next.train.headsign }
    /// Counted from where the train is: the green dot. Otherwise it's the timetable's.
    public var isLive: Bool { next.timing.status == .live }

    public struct ID: Hashable, Sendable {
        public let lineID: String
        public let destination: String
    }

    /// As far off as this, a clock time says more than a wait
    private static let soonMinutes = 60

    private struct Way: Hashable {
        let lineID: String
        let directionID: Int?
        let isLoop: Bool
    }

    /// Trains by line and place. A few a day turn short of the end: one hours off is no use beside the next train the
    /// same way, so its place is left out. The Loop is a way of its own, since the Brown Line goes there and on back to
    /// Kimball in one direction.
    static func worthShowing<T>(
        _ coming: [T], now: Date,
        _ read: (T) -> (lineID: String, destination: String, directionID: Int?, timing: Timing)
    ) -> [ID: [T]] {
        func way(_ train: T) -> Way {
            let train = read(train)
            return Way(lineID: train.lineID, directionID: train.directionID, isLoop: train.destination == "Loop")
        }
        func isSoon(_ train: T) -> Bool { read(train).timing.wait(now: now).minutes < soonMinutes }
        let places = Dictionary(grouping: coming) { ID(lineID: read($0).lineID, destination: read($0).destination) }
        let soonWays = Set(coming.filter(isSoon).map(way))
        return places.filter { _, trains in trains.contains(where: isSoon) || !soonWays.contains(way(trains[0])) }
    }

    /// `departures`: at least one, in order, none gone
    init(id: ID, departures: [Departure], now: Date) {
        func minutes(_ departure: Departure) -> Int { departure.timing.wait(now: now).minutes }
        self.id = id
        next = departures[0]
        then = departures.dropFirst().prefix(2).filter { minutes($0) < Self.soonMinutes }
        let first = minutes(next)
        wait = first < 1 ? "Due" : first >= Self.soonMinutes ? ChicagoTime.clock(next.timing.expected) : "\(first) min"
        thenText = then.isEmpty ? nil : "then \(then.map { "\(minutes($0))" }.joined(separator: ", ")) min"
    }
}
