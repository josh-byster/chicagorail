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

    var place: GlancePlace? {
        station.map { .station(GlanceStation($0.station), direction: trains.direction) }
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
