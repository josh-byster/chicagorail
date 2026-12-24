import ChicagoRailKit
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Recorded answers from the real API, and the moment they're from, so the whole app runs offline and looks the
/// same every time.
///
///     let api = RailAPI(transport: FixtureTransport(), clock: Fixtures.clock)
///
/// Metra's are the API's own answers from its real schedule for that moment, with realtime written to show every
/// state: 1251 is 22 minutes late and skipping Route 59, 1267 canceled, 1284 early, 1275 ending short. To Western Ave, three lines
/// share the way and one train is canceled. The L's are a
/// recording of real trains with 13 hours added; Howard's board is as it is without live data.
public enum Fixtures {
    /// Wednesday, December 23, 2026, 5:09 PM in Chicago
    public static let now = Date(timeIntervalSince1970: 1_798_067_340)
    public static let clock = RailClock.fixed(now)
    public static let day = ServiceDay(rawValue: "2026-12-23")!

    /// Stations with a recorded board; any other's is empty
    public static let boards = [naperville, unionStation, clarkLake, belmont, howard]
    public static let naperville = "NAPERVILLE"
    public static let unionStation = "CUS"
    /// Blue, Brown, Green, Orange, Pink and Purple, many of them live
    public static let clarkLake = "40380"
    public static let belmont = "41320"
    /// All scheduled
    public static let howard = "40900"

    /// Trains with their stops recorded; any other isn't found. Trips: Union Station to Naperville (tomorrow too) and
    /// back, and O'Hare (40890) to Clark/Lake.
    public static let lateTrain = run("BNSF_BN1251_V2_B")
    public static let earlyTrain = run("BNSF_BN1284_V2_B")
    public static let canceledTrain = run("BNSF_BN1267_V2_B")
    /// Leaving Union Station in a minute
    public static let nextTrain = run("BNSF_BN1265_V2_B")
    /// Not running its whole route, which only its alert says
    public static let shortenedTrain = run("BNSF_BN1275_V2_B")
    /// Clark/Lake's next Blue Line trains, to Forest Park and to O'Hare
    public static let blueLineTrains = [run("93282622130"), run("93282648538")]
    /// A Brown Line train that goes around the Loop and back, and calls at Belmont twice
    public static let brownLineTrain = run("93282618180")

    private static func run(_ tripID: String) -> RunID { RunID(tripID: tripID, day: day) }
}

public struct FixtureTransport: Transport {
    /// Every request fails as it does with no connection
    public var isOffline: Bool
    /// How long each answer takes, to see loading states
    public var delay: Duration

    public init(isOffline: Bool = false, delay: Duration = .zero) {
        self.isOffline = isOffline
        self.delay = delay
    }

    public func get(_ url: URL) async throws -> TransportResponse {
        if delay > .zero { try await Task.sleep(for: delay) }
        if isOffline { throw URLError(.notConnectedToInternet) }
        let query = Dictionary(
            (URLComponents(url: url, resolvingAgainstBaseURL: true)?.queryItems ?? []).map { ($0.name, $0.value ?? "") }
        ) { first, _ in first }
        let path = Array(url.pathComponents.drop { $0 != "v1" }.dropFirst())
        return try answer(path, query) ?? TransportResponse(
            status: 404, body: Data(#"{"type":"https://api.chicagorail.app/problems/trip-not-found","status":404}"#.utf8)
        )
    }

    private func answer(_ path: [String], _ query: [String: String]) throws -> TransportResponse? {
        let agency = query["agency"].flatMap(Agency.init(rawValue:)) ?? agency(ofLine: query["route_id"])
        let line = query["route_id"]
        let isToday = (query["service_date"] ?? Fixtures.day.rawValue) == Fixtures.day.rawValue
        let day = isToday ? "" : "-\(query["service_date"] ?? "")"

        switch path.first {
        case "routes" where path.count == 1:
            return ok(BundledData.lines(agency))
        case "routes":
            return recorded("route-\(path[1])")
        case "stops" where path.count == 1 && query["near"] != nil:
            return recorded("stops-near-\(agency.rawValue)")
        case "stops" where path.count == 1:
            let all = try object(BundledData.stations(agency))
            return try ok(keeping(all, "stops") { line == nil || ($0["route_ids"] as? [String])?.contains(line!) == true })
        case "stops" where path.count == 2:
            return try station(path[1]).map(ok)
        case "stops" where path[2] == "reachable":
            return try recorded("reachable-\(path[1])-\(query["role"] ?? "")") ?? stationsOnSameLines(as: path[1])
        case "stops":
            guard let board = recorded("departures-\(path[1])\(day)") else { return try emptyBoard(path[1]) }
            return try ok(keeping(object(board.body), "events") { line == nil || ($0["trip"] as? JSON)?["route_id"] as? String == line })
        case "trips" where path.count == 1:
            let ends = "\(query["origin"] ?? "")-\(query["destination"] ?? "")"
            return try recorded("trips-\(query["after"] == nil ? "" : "underway-")\(ends)\(day)") ?? noTrips(query)
        case "trips":
            return recorded("trip-\(path[1])")
        case "vehicles":
            guard let all = recorded("vehicles-\(agency.rawValue)") else { return nil }
            return try ok(keeping(object(all.body), "vehicles") { line == nil || ($0["trip"] as? JSON)?["route_id"] as? String == line })
        case "alerts":
            return recorded("alerts-\(agency.rawValue)")
        default:
            return nil
        }
    }

    // MARK: Answers nobody recorded, made from the ones they did

    private func station(_ id: String) throws -> JSON? {
        try Agency.allCases.lazy
            .flatMap { try object(BundledData.stations($0))["stops"] as? [JSON] ?? [] }
            .first { $0["stop_id"] as? String == id }
    }

    private func emptyBoard(_ id: String) throws -> TransportResponse? {
        try station(id).map { try ok(["stop": $0, "events": [], "alerts": []].merging(liveness) { a, _ in a }) }
    }

    private func noTrips(_ query: [String: String]) throws -> TransportResponse? {
        guard let origin = try station(query["origin"] ?? ""),
              let destination = try station(query["destination"] ?? "") else { return nil }
        let empty: JSON = ["origin": origin, "destination": destination, "trips": [], "alerts": []]
        return try ok(empty.merging(liveness) { a, _ in a })
    }

    private func stationsOnSameLines(as id: String) throws -> TransportResponse? {
        guard let lines = try station(id)?["route_ids"] as? [String] else { return nil }
        let isL = id.allSatisfy(\.isNumber)
        return try ok(keeping(object(BundledData.stations(isL ? .cta : .metra)), "stops") { other in
            other["stop_id"] as? String != id && !Set(other["route_ids"] as? [String] ?? []).isDisjoint(with: lines)
        })
    }

    private var liveness: JSON {
        ["realtime": ["configured": true, "available": true], "generated_at": Fixtures.now.formatted(.iso8601)]
    }

    // MARK: -

    private typealias JSON = [String: Any]

    private func agency(ofLine id: String?) -> Agency {
        id.flatMap(Line.bundled)?.agency ?? .metra
    }

    private func recorded(_ name: String) -> TransportResponse? {
        Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Recorded")
            .flatMap { try? Data(contentsOf: $0) }
            .map(ok)
    }

    private func object(_ data: Data) throws -> JSON {
        try JSONSerialization.jsonObject(with: data) as? JSON ?? [:]
    }

    private func keeping(_ object: JSON, _ list: String, _ isKept: (JSON) -> Bool) -> JSON {
        var object = object
        object[list] = (object[list] as? [JSON] ?? []).filter(isKept)
        return object
    }

    private func ok(_ object: JSON) throws -> TransportResponse {
        ok(try JSONSerialization.data(withJSONObject: object))
    }

    private func ok(_ body: Data) -> TransportResponse { TransportResponse(status: 200, body: body) }
}
