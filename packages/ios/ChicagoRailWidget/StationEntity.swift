import AppIntents
import ChicagoRailKit

/// Any station, Metra's or the L's.
struct StationEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Station"
    static let defaultQuery = StationQuery()

    let station: Station

    var id: String { station.id }
    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(station.name)", subtitle: "\(station.subtitle)")
    }
}

struct StationQuery: EntityStringQuery {
    func entities(for ids: [String]) async throws -> [StationEntity] {
        ids.compactMap { id in Station.bundled.first { $0.id == id } }.map(StationEntity.init)
    }

    func entities(matching text: String) async throws -> [StationEntity] {
        Station.bundled.matching(text).prefix(30).map(StationEntity.init)
    }

    func suggestedEntities() async throws -> [StationEntity] {
        let recents = UserDefaults(suiteName: "group.com.chicagorail.app")?.stringArray(forKey: Station.recentsKey)
        return Station.suggested(recents: recents ?? []).map(StationEntity.init)
    }
}

/// A station direct trains go to from the one a trip starts at.
struct DestinationEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Station"
    static let defaultQuery = DestinationQuery()

    let station: Station

    var id: String { station.id }
    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(station.name)", subtitle: "\(station.subtitle)")
    }
}

struct DestinationQuery: EntityStringQuery {
    @IntentParameterDependency<ChooseTrip>(\.$origin) private var trip

    func entities(for ids: [String]) async throws -> [DestinationEntity] {
        ids.compactMap { id in Station.bundled.first { $0.id == id } }.map(DestinationEntity.init)
    }

    func entities(matching text: String) async throws -> [DestinationEntity] {
        try await reachable().matching(text).prefix(30).map(DestinationEntity.init)
    }

    func suggestedEntities() async throws -> [DestinationEntity] {
        try await reachable().map(DestinationEntity.init)
    }

    /// Empty until there's somewhere to go from. Offline, every station on the same lines.
    private func reachable() async throws -> [Station] {
        guard let chosen = trip?.origin else { return [] }
        let origin = chosen.station
        if let found = try? await RailAPI().destinations(from: origin.id) {
            let ids = Set(found.map(\.id))
            return Station.bundled.filter { ids.contains($0.id) }
        }
        return Station.bundled.filter { station in
            station.id != origin.id && station.isL == origin.isL && !Set(station.lineIDs).isDisjoint(with: origin.lineIDs)
        }
    }
}
