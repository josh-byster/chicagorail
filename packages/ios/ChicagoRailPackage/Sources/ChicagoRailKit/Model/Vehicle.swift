import Foundation

/// A train reporting where it is.
public struct Vehicle: Hashable, Sendable, Identifiable {
    public let train: Train
    public let line: Line
    public let day: ServiceDay
    public let coordinate: Coordinate
    /// Degrees clockwise from north
    public let bearing: Double?
    public let measuredAt: Date
    /// The stop it's at or heading to, when that's known
    public let nextStop: StationRef?
    /// When it gets there
    public let nextTiming: Timing?
    /// Standing at `nextStop`
    public let isAtStop: Bool
    /// Leaving its first stop, and reaching its last
    public let departs, arrives: Timing

    public var id: RunID { RunID(tripID: train.tripID, day: day) }
    public var journey: Journey { Journey(departs: departs, arrives: arrives) }
    public var nextIsLast: Bool { nextStop?.id == train.destination.id }

    /// How it's running where it ends, whose time is beside it; at its next stop when there's no live word of that
    public var status: RunningStatus { arrives.status.isLive ? arrives.status : nextTiming?.status ?? .scheduled }

    /// "BNSF 1251 · Western Springs in 2 min", or "BNSF 1251 · Arriving in 1 min" when only its last stop is left
    public func details(now: Date) -> String {
        let name = train.label(on: line)
        guard let nextStop else { return name }
        let place = nextIsLast ? "Arriving" : nextStop.shortName
        guard let wait = nextTiming?.wait(now: now) else { return nextIsLast ? name : "\(name) · \(place)" }
        return "\(name) · \(place) \(wait.isNow ? "now" : wait.phrase)"
    }

    /// "Train 1251", or "Red Line" on the L
    public var title: String { train.title(on: line) }

    /// Whether what's typed is in its number, line or destination
    public func matches(_ query: String) -> Bool {
        let typed = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return typed.isEmpty || [train.number ?? "", line.id, line.name, train.headsign]
            .contains { $0.lowercased().contains(typed) }
    }
}

extension Sequence<Vehicle> {
    /// Soonest to reach its last stop first
    public func bySoonestArrival() -> [Vehicle] {
        sorted {
            $0.arrives.expected == $1.arrives.expected
                ? inLineOrder($0, $1)
                : $0.arrives.expected < $1.arrives.expected
        }
    }

    /// By line, then by train number
    public func byLineAndNumber() -> [Vehicle] { sorted(by: inLineOrder) }
}

private func inLineOrder(_ a: Vehicle, _ b: Vehicle) -> Bool {
    if a.line.id != b.line.id { return a.line.id < b.line.id }
    let order = (a.train.number ?? "").compare(b.train.number ?? "", options: .numeric)
    return order == .orderedSame ? a.train.tripID < b.train.tripID : order == .orderedAscending
}

extension Vehicle: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case train = "trip"
        case line = "route"
        case day = "service_date"
        case position
        case nextStop = "stop"
        case nextTiming = "stop_arrival"
        case departs = "origin_departure"
        case arrives = "destination_arrival"
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        train = try values.decode(Train.self, forKey: .train)
        line = try values.decode(Line.self, forKey: .line)
        day = try values.decode(ServiceDay.self, forKey: .day)
        let position = try values.decode(WirePosition.self, forKey: .position)
        coordinate = position.coordinate
        bearing = position.bearing
        measuredAt = position.measuredAt
        isAtStop = position.isAtStop
        nextStop = try values.decodeIfPresent(StationRef.self, forKey: .nextStop)
        nextTiming = try values.decodeIfPresent(WireCall.self, forKey: .nextTiming)?.timing(on: line)
        departs = try values.decode(WireCall.self, forKey: .departs).timing(on: line)
        arrives = try values.decode(WireCall.self, forKey: .arrives).timing(on: line)
    }
}
