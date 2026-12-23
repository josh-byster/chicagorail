import Foundation

/// Gets what a widget shows, keeping the last answer for when there's no new one.
public struct GlanceLoader: Sendable {
    private let api: RailAPI
    private let cache: any GlanceCache

    public init(api: RailAPI = RailAPI(), cache: any GlanceCache = GlanceFiles()) {
        self.api = api
        self.cache = cache
    }

    /// `place`: nil until something is picked
    public func timeline(for place: GlancePlace?, showing choice: GlanceChoice) async -> GlanceTimeline {
        let now = api.clock.now
        guard let place else { return GlanceTimeline(nothingPickedAt: now) }
        do {
            let glance = try await load(place, now: now)
            if let data = try? JSONEncoder().encode(glance) { cache.set(data, forKey: Self.key(place)) }
            return GlanceTimeline(glance, place: place, now: now, showing: choice)
        } catch {
            let problem = error as? RailError ?? .unreachable
            // A station that's gone from the schedule has no trains, whatever it had before
            let last = problem.canRetry ? cached(place) : nil
            return GlanceTimeline(last, problem: problem, place: place, now: now, showing: choice)
        }
    }

    private func cached(_ place: GlancePlace) -> Glance? {
        cache.data(forKey: Self.key(place)).flatMap { try? JSONDecoder().decode(Glance.self, from: $0) }
    }

    /// Today's trains; near the end of the day, tomorrow's as well
    private func load(_ place: GlancePlace, now: Date) async throws -> Glance {
        let today = try await load(place, on: nil)
        guard today.trains.count(where: { !$0.hasGone(now: now) && !$0.timing.isOff }) < 4,
              let tomorrow = try? await load(place, on: ServiceDay(containing: now).adding(days: 1))
        else { return today }
        let known = Set(today.trains.map(\.id))
        return Glance(
            place: place, trains: today.trains + tomorrow.trains.filter { !known.contains($0.id) },
            isLive: today.isLive, generatedAt: today.generatedAt
        )
    }

    private func load(_ place: GlancePlace, on day: ServiceDay?) async throws -> Glance {
        let most = 100
        let trains: [GlanceTrain]
        let answer: any LiveAnswer
        switch place {
        case .station(let station, let direction):
            let board = try await api.board(at: station.id, day: day)
            trains = board.departures
                .filter { direction == nil || station.isL || $0.train.direction == direction }
                .map(GlanceTrain.init)
            answer = board
        case .trip(let from, let to):
            let search = try await api.trips(from: from.id, to: to.id, day: day)
            trains = search.trips.map(GlanceTrain.init)
            answer = search
        }
        return Glance(
            place: place, trains: Array(trains.prefix(most)), isLive: answer.isLive, generatedAt: answer.generatedAt,
            isCut: trains.count >= most
        )
    }

    private static func key(_ place: GlancePlace) -> String {
        switch place {
        case .station(let station, let direction): "glance-\(station.id)-\(direction?.rawValue ?? "all")"
        case .trip(let from, let to): "glance-\(from.id)-\(to.id)"
        }
    }
}

/// Where the last answers are kept.
public protocol GlanceCache: Sendable {
    func data(forKey key: String) -> Data?
    func set(_ data: Data, forKey key: String)
}

/// Files the system may clear when space is short.
public struct GlanceFiles: GlanceCache {
    public init() {}

    private func file(_ key: String) -> URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "\(key).json")
    }

    public func data(forKey key: String) -> Data? { try? Data(contentsOf: file(key)) }
    public func set(_ data: Data, forKey key: String) { try? data.write(to: file(key), options: .atomic) }
}
