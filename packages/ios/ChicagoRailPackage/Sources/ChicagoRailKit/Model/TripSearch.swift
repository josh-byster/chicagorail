import Foundation

/// Direct trains between two stations.
public struct TripSearch: LiveAnswer, Hashable {
    public let origin: Station
    public let destination: Station
    /// In the order they're expected to leave
    public let trips: [Trip]
    /// About the lines between them
    public let alerts: [ServiceAlert]
    public let isLive: Bool
    public let generatedAt: Date

    public var lines: [Line] { distinct(trips.map(\.line)) }

    /// Trains that haven't left, one line's if asked, canceled ones among them
    public func upcoming(now: Date, lineID: String? = nil) -> [Trip] {
        trips.filter { !$0.departure.hasGone(now: now) && (lineID == nil || $0.line.id == lineID) }
    }

    /// The next train a rider can take: it's running, stops at both ends, and hasn't left
    public func next(now: Date, lineID: String? = nil) -> Trip? {
        upcoming(now: now, lineID: lineID).first { $0.trouble == nil }
    }

    /// Trains on their way between the two, last to leave first. Ask with `RailAPI.tripsUnderway`:
    /// a train drops off the list of ones to catch as it leaves.
    public func underway(now: Date) -> [Trip] {
        trips
            .filter { $0.trouble == nil && $0.departure.expected <= now && $0.arrival.expected > now }
            .sorted { $0.departure.expected > $1.departure.expected }
    }
}

extension TripSearch: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case origin, destination, trips, alerts
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        origin = try values.decode(Station.self, forKey: .origin)
        destination = try values.decode(Station.self, forKey: .destination)
        trips = try values.decode([Trip].self, forKey: .trips)
        alerts = try values.decodeIfPresent([ServiceAlert].self, forKey: .alerts) ?? []
        (isLive, generatedAt) = try WireAnswer(from: decoder).values
    }
}

extension Sequence<Trip> {
    /// Trains of more than one line make the trip, so which line each is on has to be said
    public var areOfSeveralLines: Bool { Set(map(\.line.id)).count > 1 }
}

/// One train, from where a rider gets on to where they get off.
public struct Trip: Hashable, Sendable, Identifiable {
    public let train: Train
    public let line: Line
    public let day: ServiceDay
    public let departure: Timing
    public let arrival: Timing
    /// How many stops it makes on the way
    public let stopsBetween: Int
    public let alerts: [ServiceAlert]
    let scheduledMinutes: Int
    let departureSequence: Int

    /// The train to open
    public var run: RunID { RunID(tripID: train.tripID, day: day) }
    /// An L train can leave a station near the Loop twice, so which call is part of it
    public var id: Departure.ID { Departure.ID(run: run, stopSequence: departureSequence) }
    public var journey: Journey { Journey(departs: departure, arrives: arrival) }

    /// Minutes on board: as it's running when both ends are live, else as scheduled
    public var rideMinutes: Int {
        departure.status.isLive && arrival.status.isLive && trouble == nil ? journey.minutes : scheduledMinutes
    }

    /// Why a rider can't take it
    public var trouble: Trouble? {
        if departure.status == .canceled || arrival.status == .canceled { return .canceled }
        if departure.status == .skipped { return .skipsOrigin }
        return arrival.status == .skipped ? .skipsDestination : nil
    }

    /// How it's running, for one badge: any trouble, else how it is where the rider gets on
    public var status: RunningStatus {
        switch trouble {
        case .canceled: .canceled
        case .skipsOrigin, .skipsDestination: .skipped
        case nil: departure.status
        }
    }

    public enum Trouble: Hashable, Sendable {
        case canceled, skipsOrigin, skipsDestination
    }
}

extension Trip: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case train = "trip"
        case line = "route"
        case day = "service_date"
        case departure, arrival, alerts
        case stopsBetween = "stops_between"
        case scheduledSeconds = "scheduled_duration_seconds"
    }

    enum CallKeys: String, CodingKey, CaseIterable {
        case stopSequence = "stop_sequence"
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        train = try values.decode(Train.self, forKey: .train)
        line = try values.decode(Line.self, forKey: .line)
        day = try values.decode(ServiceDay.self, forKey: .day)
        departure = try values.decode(WireCall.self, forKey: .departure).timing(on: line)
        arrival = try values.decode(WireCall.self, forKey: .arrival).timing(on: line)
        departureSequence = try values.nestedContainer(keyedBy: CallKeys.self, forKey: .departure)
            .decode(Int.self, forKey: .stopSequence)
        stopsBetween = try values.decode(Int.self, forKey: .stopsBetween)
        alerts = try values.decodeIfPresent([ServiceAlert].self, forKey: .alerts) ?? []
        scheduledMinutes = Int((try values.decode(Double.self, forKey: .scheduledSeconds) / 60).rounded())
    }
}
