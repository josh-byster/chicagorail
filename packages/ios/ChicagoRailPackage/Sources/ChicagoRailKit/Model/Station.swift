import Foundation

/// Anything that names a station: `Station` and `StationRef`.
public protocol StationNamed: Sendable {
    /// `NAPERVILLE`, `40380`
    var id: String { get }
    /// As the API has it: "Naperville", "Damen (Blue)"
    var name: String { get }
}

extension StationNamed {
    /// The L's stations are numbers; Metra's are words
    public var isL: Bool { Agency(ofStation: id) == .cta }

    /// "Damen" for "Damen (Blue)", for where its line is already clear. In a list of stations use `name`:
    /// the L has several called Damen or Western. Metra's "47th St. (Kenwood)" stays whole.
    public var shortName: String {
        guard name.hasSuffix(")"), let bracket = name.range(of: " (", options: .backwards) else { return name }
        let first = name[bracket.upperBound...].prefix { $0.isLetter }
        return Line.lNames.values.contains(String(first)) ? String(name[..<bracket.lowerBound]) : name
    }

    /// Over a station's own page: "Northbrook Station", "Millennium Station"
    public var title: String {
        shortName.lowercased().hasSuffix("station") ? shortName : "\(shortName) Station"
    }
}

extension Agency {
    init(ofStation id: String) {
        self = !id.isEmpty && id.allSatisfy { $0.isASCII && $0.isNumber } ? .cta : .metra
    }

    /// "L · Red, Purple", "Metra · BNSF"
    func subtitle(lineIDs: [String]) -> String {
        lineIDs.isEmpty ? name : "\(name) · \(lineIDs.map(Line.badge(forID:)).joined(separator: ", "))"
    }
}

public struct Station: StationNamed, Hashable, Identifiable {
    public let id: String
    public let name: String
    /// Other names riders use: "Ogilvie" for Chicago OTC
    public let aliases: [String]
    public let coordinate: Coordinate
    /// The lines that stop here: see `Line.bundled(_:)`
    public let lineIDs: [String]
    /// Nil when it isn't known
    public let isAccessible: Bool?
    /// From the point asked about, in `RailAPI.stations(near:)`
    public let distanceMeters: Double?

    public init(
        id: String, name: String, aliases: [String] = [], coordinate: Coordinate,
        lineIDs: [String] = [], isAccessible: Bool? = nil, distanceMeters: Double? = nil
    ) {
        self.id = id
        self.name = name
        self.aliases = aliases
        self.coordinate = coordinate
        self.lineIDs = lineIDs
        self.isAccessible = isAccessible
        self.distanceMeters = distanceMeters
    }

    /// Under its name in a list, where stations share names: "L · Red, Purple", "Metra · BNSF"
    public var subtitle: String { Agency(ofStation: id).subtitle(lineIDs: lineIDs) }

    /// Every station as of this version of the app, so finding one works before the API answers, or without it
    public static let bundled: [Station] = Agency.allCases.flatMap {
        (try? JSONDecoder.rail.decode(WireStations.self, from: BundledData.stations($0)))?.stops ?? []
    }
}

extension Station: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case id = "stop_id"
        case name
        case aliases = "also_known_as"
        case lat, lon
        case lineIDs = "route_ids"
        case wheelchair = "wheelchair_boarding"
        case distanceMeters = "distance_meters"
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        id = try values.decode(String.self, forKey: .id)
        name = try values.decode(String.self, forKey: .name)
        aliases = try values.decodeIfPresent([String].self, forKey: .aliases) ?? []
        coordinate = Coordinate(
            latitude: try values.decode(Double.self, forKey: .lat),
            longitude: try values.decode(Double.self, forKey: .lon)
        )
        lineIDs = try values.decodeIfPresent([String].self, forKey: .lineIDs) ?? []
        isAccessible = switch try values.decodeIfPresent(String.self, forKey: .wheelchair) {
        case "accessible": true
        case "not_accessible": false
        default: nil
        }
        distanceMeters = try values.decodeIfPresent(Double.self, forKey: .distanceMeters)
    }
}

struct WireStations: Decodable {
    let stops: [Station]
}

/// A station, where which one is all that's needed.
public struct StationRef: StationNamed, Hashable, Identifiable, Decodable {
    public let id: String
    public let name: String

    public init(id: String, name: String) {
        self.id = id
        self.name = name
    }

    enum CodingKeys: String, CodingKey, CaseIterable {
        case id = "stop_id"
        case name
    }
}

public struct Coordinate: Hashable, Codable, Sendable {
    public let latitude, longitude: Double

    public init(latitude: Double, longitude: Double) {
        self.latitude = latitude
        self.longitude = longitude
    }

    /// In meters, near enough within a city
    public func distance(to other: Coordinate) -> Double {
        let perDegree = 111_195.0
        let north = (other.latitude - latitude) * perDegree
        let east = (other.longitude - longitude) * perDegree * cos(latitude * .pi / 180)
        return (north * north + east * east).squareRoot()
    }
}
