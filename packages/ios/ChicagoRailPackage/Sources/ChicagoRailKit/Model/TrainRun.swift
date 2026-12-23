import Foundation

/// One train on one day, stop by stop.
public struct TrainRun: LiveAnswer, Hashable, Identifiable {
    public let train: Train
    public let line: Line
    public let day: ServiceDay
    /// First to last; never empty
    public let stops: [TrainStop]
    /// About this train
    public let alerts: [ServiceAlert]
    /// About its line
    public let lineAlerts: [ServiceAlert]
    public let isCanceled: Bool
    /// Where it reports being
    public let coordinate: Coordinate?
    public let isLive: Bool
    public let generatedAt: Date
    let progress: WireProgress
    let isAtStop: Bool

    public var id: RunID { RunID(tripID: train.tripID, day: day) }
    public var origin: TrainStop { stops[0] }
    public var terminus: TrainStop { stops[stops.count - 1] }
    public var journey: Journey { Journey(departs: origin.timing, arrives: terminus.timing) }

    /// "Train 1251", or "Red Line" on the L
    public var title: String { train.title(on: line) }

    /// "Aurora", or "Loop and back" for an L train that ends where it began
    public var goingTo: String {
        stops.count > 2 && origin.station.id == terminus.station.id ? "\(train.headsign) and back" : train.headsign
    }

    /// Out there now. Metra keeps to its timetable closely enough to go by the clock when a train isn't
    /// reporting; the L doesn't, so an L train that isn't reporting is never said to be anywhere.
    public var isRunning: Bool { nextIndex != nil }

    /// Where it is comes from its own report, rather than the clock
    public var isTracked: Bool { isRunning && progress.source == .reported }

    /// The stop it's at or heading to, while it's running
    public var nextStop: TrainStop? { nextIndex.map { stops[$0] } }

    /// The same, as an index into `stops`
    public var nextIndex: Int? {
        guard progress.state == .running, !line.isL || progress.source == .reported,
              let index = progress.stopIndex, stops.indices.contains(index)
        else { return nil }
        return index
    }

    /// How it's doing: at its next stop, or the first after that Metra says anything about.
    /// `.scheduled` when nothing is said, or it isn't running.
    public var status: RunningStatus {
        if isCanceled { return .canceled }
        guard let nextIndex else { return .scheduled }
        return stops[nextIndex...].map(\.timing).first { $0.status.isLive && !$0.isOff }?.status ?? .scheduled
    }

    /// Where to draw it on a diagram of its stops; nil unless it's running.
    ///
    /// Between stops it moves with the clock, timed to reach the next one when it's expected there, and waits
    /// there until the API says it has gone on. So it glides if redrawn often, and never passes a stop early.
    public func position(now: Date) -> TrainPosition? {
        guard let next = nextIndex else { return nil }
        guard let previous = stops[..<next].lastIndex(where: { !$0.timing.isOff }) else {
            return TrainPosition(previousIndex: nil, nextIndex: next, fraction: 1)
        }
        let leg = stops[next].timetableArrival.timeIntervalSince(stops[previous].timetableDeparture)
        let left = stops[next].timing.expected.timeIntervalSince(now)
        let fraction = isAtStop || left <= 0 ? 1 : leg <= 0 ? 0 : max(0, 1 - left / leg)
        return TrainPosition(previousIndex: previous, nextIndex: next, fraction: fraction)
    }

    /// Whether it has been to a stop, is at or heading to it, or has yet to
    public func phase(of index: Int) -> StopPhase {
        if progress.state == .finished { return .passed }
        guard let nextIndex else { return .ahead }
        return index < nextIndex ? .passed : index == nextIndex ? .next : .ahead
    }

    public enum StopPhase: Hashable, Sendable { case passed, next, ahead }
}

/// A train between two of its stops.
public struct TrainPosition: Hashable, Sendable {
    /// The stop it left, as an index into `TrainRun.stops`; nil while it's still at its first.
    /// More than one before `nextIndex` when it's skipping some.
    public let previousIndex: Int?
    /// The stop it's at or heading to
    public let nextIndex: Int
    /// How far from one to the other, 0 to 1; 1 is at the next stop
    public let fraction: Double

    /// The same as one number, for evenly spaced stops: 2.5 is halfway from the third to the fourth
    public var stopOffset: Double {
        let from = Double(previousIndex ?? nextIndex)
        return from + (Double(nextIndex) - from) * fraction
    }
}

public struct TrainStop: Hashable, Sendable, Identifiable {
    public let station: StationRef
    public let sequence: Int
    /// When it leaves the first stop, or gets to any other
    public let timing: Timing
    let timetableArrival: Date
    let timetableDeparture: Date

    /// A train can call at a station twice, but at each sequence once
    public var id: Int { sequence }

    /// `TripCall` in the API
    struct Wire: Decodable {
        let station: StationRef
        let sequence: Int
        let time, arrival, departure: WireCall

        enum CodingKeys: String, CodingKey, CaseIterable {
            case station = "stop"
            case sequence = "stop_sequence"
            case time, arrival, departure
        }

        func stop(on line: Line) -> TrainStop {
            TrainStop(
                station: station, sequence: sequence, timing: time.timing(on: line),
                timetableArrival: arrival.scheduled, timetableDeparture: departure.scheduled
            )
        }
    }
}

struct WireProgress: Hashable, Decodable {
    let state: State
    let stopIndex: Int?
    let source: Source?

    enum State: String, LenientEnum {
        case running, finished, canceled
        case notStarted = "not_started"
        /// Something this version doesn't know about: claim nothing about where it is
        static let unrecognized = State.notStarted
    }

    enum Source: String, LenientEnum {
        case reported, schedule
        static let unrecognized = Source.schedule
    }

    enum CodingKeys: String, CodingKey, CaseIterable {
        case state
        case stopIndex = "stop_index"
        case source
    }
}

/// `VehiclePosition` in the API
struct WirePosition: Decodable {
    let lat, lon: Double
    let bearing: Double?
    let status: String?
    let measuredAt: Date

    var coordinate: Coordinate { Coordinate(latitude: lat, longitude: lon) }
    var isAtStop: Bool { status == "stopped_at" }

    enum CodingKeys: String, CodingKey, CaseIterable {
        case lat, lon, bearing
        case status = "current_status"
        case measuredAt = "measured_at"
    }
}

extension TrainRun: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case train = "trip"
        case line = "route"
        case day = "service_date"
        case stops = "calls"
        case alerts
        case lineAlerts = "line_alerts"
        case isCanceled = "canceled"
        case vehicle, progress
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        let line = try values.decode(Line.self, forKey: .line)
        self.line = line
        train = try values.decode(Train.self, forKey: .train)
        day = try values.decode(ServiceDay.self, forKey: .day)
        stops = try values.decode([TrainStop.Wire].self, forKey: .stops).map { $0.stop(on: line) }
        guard !stops.isEmpty else {
            throw DecodingError.dataCorruptedError(forKey: .stops, in: values, debugDescription: "No stops")
        }
        alerts = try values.decodeIfPresent([ServiceAlert].self, forKey: .alerts) ?? []
        lineAlerts = try values.decodeIfPresent([ServiceAlert].self, forKey: .lineAlerts) ?? []
        isCanceled = try values.decode(Bool.self, forKey: .isCanceled)
        let vehicle = try values.decodeIfPresent(WirePosition.self, forKey: .vehicle)
        coordinate = vehicle?.coordinate
        isAtStop = vehicle?.isAtStop ?? false
        progress = try values.decode(WireProgress.self, forKey: .progress)
        (isLive, generatedAt) = try WireAnswer(from: decoder).values
    }
}
