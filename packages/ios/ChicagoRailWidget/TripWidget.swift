import AppIntents
import ChicagoRailKit
import ChicagoRailWidgetViews
import SwiftUI
import WidgetKit

/// The next trains from one station to another.
struct TripWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: "trip", intent: ChooseTrip.self, provider: GlanceProvider<ChooseTrip>(kind: .trip)
        ) { entry in
            GlanceWidgetView(.trip, entry: entry)
        }
        .configurationDisplayName("Trip")
        .description("The next direct trains from one station to another.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
        .contentMarginsDisabled()
    }
}

struct ChooseTrip: WidgetConfigurationIntent, GlanceIntent {
    static let title: LocalizedStringResource = "Choose Trip"
    static let description = IntentDescription("Where to get on, and where to get off.")

    @Parameter(title: "From")
    var origin: StationEntity?

    @Parameter(title: "To")
    var destination: DestinationEntity?

    init() {}

    var place: GlancePlace? {
        guard let origin, let destination else { return nil }
        return .trip(from: GlanceStation(origin.station), to: GlanceStation(destination.station))
    }
}
