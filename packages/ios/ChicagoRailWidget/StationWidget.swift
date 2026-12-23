import AppIntents
import ChicagoRailKit
import ChicagoRailWidgetViews
import SwiftUI
import WidgetKit

/// The next trains at a station.
struct StationWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: "station", intent: ChooseStation.self, provider: GlanceProvider<ChooseStation>(kind: .station)
        ) { entry in
            GlanceWidgetView(.station, entry: entry)
        }
        .configurationDisplayName("Station")
        .description("The next trains at a station you choose.")
        .supportedFamilies([
            .systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline,
        ])
        .contentMarginsDisabled()
    }
}

struct ChooseStation: WidgetConfigurationIntent, GlanceIntent {
    static let title: LocalizedStringResource = "Choose Station"
    static let description = IntentDescription("Whose trains to show.")

    @Parameter(title: "Station")
    var station: StationEntity?

    @Parameter(title: "Metra Trains", default: .all)
    var trains: TrainsToShow

    init() {}

    /// The station chosen, or until there is one the first saved
    var place: GlancePlace? {
        let saved = station?.station ?? SavedStore().stations.first
        return saved.map { .station($0, direction: trains.direction) }
    }
}

enum TrainsToShow: String, AppEnum {
    case all, inbound, outbound

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Trains"
    static let caseDisplayRepresentations: [TrainsToShow: DisplayRepresentation] = [
        .all: "Both Ways",
        .inbound: "To Downtown",
        .outbound: "From Downtown",
    ]

    var direction: Direction? { Direction(rawValue: rawValue) }
}

/// Any station, the saved ones offered first.
struct StationEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Station"
    static let defaultQuery = StationQuery()

    let station: SavedStation

    var id: String { station.id }
    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(station.name)", subtitle: "\(station.subtitle)")
    }
}

struct StationQuery: EntityStringQuery {
    func entities(for ids: [String]) async throws -> [StationEntity] {
        let saved = SavedStore().stations
        return ids.compactMap { id in
            saved.first { $0.id == id } ?? Station.bundled.first { $0.id == id }.map(SavedStation.init)
        }.map(StationEntity.init)
    }

    func entities(matching text: String) async throws -> [StationEntity] {
        Station.bundled.matching(text).prefix(30).map { StationEntity(station: SavedStation($0)) }
    }

    func suggestedEntities() async throws -> [StationEntity] {
        SavedStore().stations.map(StationEntity.init)
    }

    func defaultResult() async -> StationEntity? {
        SavedStore().stations.first.map(StationEntity.init)
    }
}
