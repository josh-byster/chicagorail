import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The Chicago Rail API, for Metra and the L.
///
///     let api = RailAPI()
///     let board = try await api.board(at: "NAPERVILLE")
///
/// Every method throws a `RailError`, or `CancellationError` when its task is cancelled (nothing to show then).
/// `day` is today in Chicago unless given.
public struct RailAPI: Sendable {
    public static let productionURL = URL(string: "https://api.chicagorail.app/v1")!

    /// The time the app goes by, here because it decides what "today" is
    public let clock: RailClock
    private let baseURL: URL
    private let transport: any Transport
    private let cache: (any AnswerCache)?

    /// `cache`: where to keep the last answers, for `remembered`
    public init(
        baseURL: URL = productionURL,
        transport: any Transport = URLSessionTransport(),
        clock: RailClock = .system,
        cache: (any AnswerCache)? = nil
    ) {
        self.baseURL = baseURL
        self.transport = transport
        self.clock = clock
        self.cache = cache
    }

    /// The same questions, answered at once by what was last heard, unless that's too old to be worth showing. Throws
    /// when there's nothing. Nil without a cache.
    public var remembered: RailAPI? {
        cache.map { RailAPI(baseURL: baseURL, transport: Memory(cache: $0), clock: clock) }
    }

    private struct Memory: Transport {
        let cache: any AnswerCache

        func get(_ url: URL) async throws -> TransportResponse {
            guard let body = cache.data(forKey: RailAPI.cacheKey(url)) else { throw URLError(.resourceUnavailable) }
            return TransportResponse(status: 200, body: body)
        }
    }

    /// Without `after` and `before`: the trains that left lately are the same question a minute later, and what has got
    /// in since is left out of its answer anyway
    private static func cacheKey(_ url: URL) -> String {
        url.absoluteString.replacing(#/(after|before)=[^&]*&?/#, with: "").replacing(#/^[a-z]+:\/\//#, with: "").replacing("/", with: "_")
    }

    /// How often to ask again while something is on screen
    public enum Refresh {
        /// Boards, trips and a train's stops
        public static let times = Duration.seconds(30)
        /// Trains on the map
        public static let vehicles = Duration.seconds(15)
        public static let alerts = Duration.seconds(60)
    }

    // MARK: Lines and stations

    public func lines(_ agency: Agency) async throws -> [Line] {
        try await get(WireLines.self, ["routes"], ["agency": agency.rawValue]).routes
    }

    /// The stops a line's trains make
    public func stops(onLine id: String) async throws -> LineStops {
        try await get(LineStops.self, ["routes", id])
    }

    /// Every station, Metra's then the L's. Until it answers, `Station.bundled` will do.
    public func stations() async throws -> [Station] {
        try await both { try await stations($0) }
    }

    public func stations(_ agency: Agency) async throws -> [Station] {
        try await stations(["agency": agency.rawValue])
    }

    public func stations(onLine id: String) async throws -> [Station] {
        try await stations(["route_id": id])
    }

    /// Metra's and the L's together, nearest first
    public func stations(near point: Coordinate, limit: Int = 10) async throws -> [Station] {
        let found = try await both { agency in
            try await stations([
                "agency": agency.rawValue, "near": "\(point.latitude),\(point.longitude)", "limit": "\(limit)",
            ])
        }
        return Array(found.sorted { ($0.distanceMeters ?? .infinity) < ($1.distanceMeters ?? .infinity) }.prefix(limit))
    }

    /// Found by the API, best match first. `matching(_:)` on a list of stations follows the same rule without asking.
    public func stations(_ agency: Agency, matching query: String) async throws -> [Station] {
        try await stations(["agency": agency.rawValue, "q": query])
    }

    public func station(_ id: String) async throws -> Station {
        try await get(Station.self, ["stops", id])
    }

    /// Where direct trains go from a station
    public func destinations(from id: String, day: ServiceDay? = nil) async throws -> [StationRef] {
        try await reachable(id, role: "origin", day: day)
    }

    /// Where direct trains to a station come from
    public func origins(to id: String, day: ServiceDay? = nil) async throws -> [StationRef] {
        try await reachable(id, role: "destination", day: day)
    }

    // MARK: Trains

    /// The trains a rider can catch at a station: what's left of today, through the last one after midnight,
    /// or all of another day. On the L today, only the next hundred.
    public func board(at stationID: String, day: ServiceDay? = nil, limit: Int? = nil) async throws -> Board {
        let day = day ?? today
        let isNow = Agency(ofStation: stationID) == .cta && day == today
        return try await get(Board.self, ["stops", stationID, "departures"], [
            "service_date": day.rawValue, "limit": (limit ?? (isNow ? 100 : nil)).map(String.init),
        ])
    }

    /// Direct trains from one station to another: what's left of today, or all of another day. On the L, the first fifty.
    public func trips(
        from origin: String, to destination: String, day: ServiceDay? = nil, limit: Int? = nil
    ) async throws -> TripSearch {
        try await get(TripSearch.self, ["trips"], [
            "origin": origin, "destination": destination, "service_date": (day ?? today).rawValue,
            "limit": (limit ?? (Agency(ofStation: origin) == .cta ? 50 : nil)).map(String.init),
        ])
    }

    /// Direct trains that left in the last few hours, for riders on one: see `TripSearch.underway(now:)`
    public func tripsUnderway(from origin: String, to destination: String) async throws -> TripSearch {
        // Longer than any Metra ride, late trains included
        let after = clock.now.addingTimeInterval(-4 * 60 * 60)
        return try await get(TripSearch.self, ["trips"], [
            "origin": origin, "destination": destination, "limit": "50",
            "after": after.formatted(.iso8601), "before": clock.now.formatted(.iso8601),
        ])
    }

    /// One train on one day
    public func train(_ run: RunID) async throws -> TrainRun {
        try await get(TrainRun.self, ["trips", run.tripID, run.day.rawValue])
    }

    /// A train's current run, when the day it set out isn't known: the API works it out, even after midnight
    public func train(tripID: String) async throws -> TrainRun {
        try await get(TrainRun.self, ["trips", tripID])
    }

    /// Every train reporting where it is
    public func vehicles(_ agency: Agency) async throws -> VehicleList {
        try await get(VehicleList.self, ["vehicles"], ["agency": agency.rawValue])
    }

    public func vehicles(onLine id: String) async throws -> VehicleList {
        try await get(VehicleList.self, ["vehicles"], ["route_id": id])
    }

    public func alerts(_ agency: Agency) async throws -> AlertList {
        try await get(AlertList.self, ["alerts"], ["agency": agency.rawValue])
    }

    // MARK: -

    private var today: ServiceDay { ServiceDay(containing: clock.now) }

    private func stations(_ query: [String: String?]) async throws -> [Station] {
        try await get(WireStations.self, ["stops"], query).stops
    }

    private func reachable(_ id: String, role: String, day: ServiceDay?) async throws -> [StationRef] {
        struct Body: Decodable { let stops: [StationRef] }
        let query = ["role": role, "service_date": (day ?? today).rawValue]
        return try await get(Body.self, ["stops", id, "reachable"], query).stops
    }

    /// Metra's and the L's. Without the L's, Metra's are still an answer.
    private func both(_ ask: @Sendable (Agency) async throws -> [Station]) async throws -> [Station] {
        async let metra = ask(.metra)
        async let l = { do { return try await ask(.cta) } catch is RailError { return [] } }()
        return try await metra + l
    }

    private func get<Body: Decodable>(
        _ type: Body.Type, _ path: [String], _ query: [String: String?] = [:]
    ) async throws -> Body {
        let url = try url(path, query)
        let response: TransportResponse
        do {
            response = try await transport.get(url)
        } catch {
            // URLSession reports a cancelled task as an error of its own
            if error is CancellationError || (error as? URLError)?.code == .cancelled { throw CancellationError() }
            throw RailError(transport: error)
        }
        try Task.checkCancellation()
        guard (200..<300).contains(response.status) else {
            throw RailError(status: response.status, body: response.body)
        }
        guard let answer = try? JSONDecoder.rail.decode(type, from: response.body) else { throw RailError.unexpected }
        if transport is Memory {
            if let live = answer as? any LiveAnswer, clock.now.timeIntervalSince(live.generatedAt) > live.lasts {
                throw RailError.unreachable
            }
        } else {
            cache?.set(response.body, forKey: Self.cacheKey(url))
        }
        return answer
    }

    private func url(_ path: [String], _ query: [String: String?]) throws -> URL {
        // Strict on purpose: "+" would otherwise reach the server as a space, and "/" as a new part of the path
        let plain = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        func encoded(_ text: String) -> String { text.addingPercentEncoding(withAllowedCharacters: plain) ?? "" }
        let parameters = query.compactMapValues(\.self).sorted { $0.key < $1.key }
            .map { "\(encoded($0.key))=\(encoded($0.value))" }
        let text = ([baseURL.absoluteString] + path.map(encoded)).joined(separator: "/")
            + (parameters.isEmpty ? "" : "?" + parameters.joined(separator: "&"))
        guard let url = URL(string: text) else { throw RailError.unexpected }
        return url
    }
}
