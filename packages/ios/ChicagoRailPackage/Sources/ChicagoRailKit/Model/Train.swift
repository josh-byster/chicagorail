import Foundation

/// A train as it's listed: its number and where it goes.
public struct Train: Hashable, Sendable {
    public let tripID: String
    /// What Metra's riders know it by: "1251". Nil on the L.
    public let number: String?
    /// Where it says it's going
    public let headsign: String
    /// Nil on the L, whose lines run through downtown
    public let direction: Direction?
    /// Which way along its line, 0 or 1: all the L says about it
    let directionID: Int?
    public let origin: StationRef
    public let destination: StationRef

    /// "Train 1251", or on the L its line's name
    func title(on line: Line) -> String { number.map { "Train \($0)" } ?? line.name }

    /// "BNSF 1251", or on the L "Blue Line"
    public func label(on line: Line) -> String { number.map { "\(line.badge) \($0)" } ?? line.name }
}

extension Train: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case tripID = "trip_id"
        case number = "short_name"
        case directionID = "direction_id"
        case headsign, direction, origin, destination
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        tripID = try values.decode(String.self, forKey: .tripID)
        number = try values.decodeIfPresent(String.self, forKey: .number)
        headsign = try values.decode(String.self, forKey: .headsign)
        direction = try values.decodeIfPresent(String.self, forKey: .direction).flatMap(Direction.init(rawValue:))
        directionID = try values.decodeIfPresent(Int.self, forKey: .directionID)
        origin = try values.decode(StationRef.self, forKey: .origin)
        destination = try values.decode(StationRef.self, forKey: .destination)
    }
}

/// One train on one day: the same trip runs again every weekday, so both parts are needed to open it.
public struct RunID: Hashable, Codable, Sendable, Identifiable {
    public let tripID: String
    public let day: ServiceDay

    public init(tripID: String, day: ServiceDay) {
        self.tripID = tripID
        self.day = day
    }

    public var id: RunID { self }
}

public enum Direction: String, CaseIterable, Codable, Sendable {
    /// Toward downtown
    case inbound
    case outbound

    /// "Inbound" or "Outbound"
    public var label: String { self == .inbound ? "Inbound" : "Outbound" }

    /// Which way most riders are going: downtown from 4 AM to noon, otherwise away from it
    public static func likely(now: Date) -> Direction {
        (4..<12).contains(ChicagoTime.hour(now)) ? .inbound : .outbound
    }
}

/// A run from one end to the other, as a bar.
public struct Journey: Hashable, Sendable {
    /// When it's expected to leave and to get in
    public let start, end: Date

    init(departs: Timing, arrives: Timing) {
        start = departs.expected
        end = arrives.expected
    }

    /// How far along it is by time, 0 to 1
    public func fraction(now: Date) -> Double {
        min(1, max(0, now.timeIntervalSince(start) / max(1, end.timeIntervalSince(start))))
    }

    /// Between the times as they're shown, without their seconds, so the three add up
    public var minutes: Int {
        func minute(_ date: Date) -> Int { Int((date.timeIntervalSince1970 / 60).rounded(.down)) }
        return max(0, minute(end) - minute(start))
    }
}

/// Something Metra or CTA says about its service, in its own words.
public struct ServiceAlert: Hashable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let text: String
    public let url: URL?
    /// It names a particular train, rather than a line or station. Only known in `RailAPI.alerts`.
    public let isAboutTrain: Bool
    /// The lines it's about. Only given in `RailAPI.alerts`.
    public let lines: [Line]
}

extension ServiceAlert: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case id, title, text, url
        case isAboutTrain = "about_train"
        case lines = "routes"
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        id = try values.decode(String.self, forKey: .id)
        title = try values.decode(String.self, forKey: .title)
        text = try values.decodeIfPresent(String.self, forKey: .text) ?? ""
        url = try values.decodeIfPresent(String.self, forKey: .url).flatMap(URL.init(string:))
        isAboutTrain = try values.decodeIfPresent(Bool.self, forKey: .isAboutTrain) ?? false
        lines = try values.decodeIfPresent([Line].self, forKey: .lines) ?? []
    }
}
