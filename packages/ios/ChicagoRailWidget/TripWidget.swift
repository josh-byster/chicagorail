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
        .description("The next trains on a trip you saved.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
        .contentMarginsDisabled()
    }
}

struct ChooseTrip: WidgetConfigurationIntent, GlanceIntent {
    static let title: LocalizedStringResource = "Choose Trip"
    static let description = IntentDescription("Which trip's trains to show.")

    @Parameter(title: "Trip")
    var trip: TripEntity?

    init() {}

    /// The trip chosen, or until there is one the first saved
    var place: GlancePlace? {
        (trip?.trip ?? SavedStore().trips.first).map(GlancePlace.trip)
    }
}

/// A saved trip.
struct TripEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Trip"
    static let defaultQuery = TripQuery()

    let trip: SavedTrip

    /// Neither railroad has ">" in its ids
    var id: String { "\(trip.origin.id)>\(trip.destination.id)" }
    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(trip.destination.name)", subtitle: "from \(trip.origin.name)")
    }
}

struct TripQuery: EntityQuery {
    /// A trip no longer saved still works on the widgets that show it
    func entities(for ids: [String]) async throws -> [TripEntity] {
        ids.compactMap { id in
            let ends = id.split(separator: ">").compactMap { end in Station.bundled.first { $0.id == end }.map(SavedStation.init) }
            return ends.count == 2 ? TripEntity(trip: SavedTrip(from: ends[0], to: ends[1])) : nil
        }
    }

    func suggestedEntities() async throws -> [TripEntity] {
        SavedStore().trips.map(TripEntity.init)
    }

    func defaultResult() async -> TripEntity? {
        SavedStore().trips.first.map(TripEntity.init)
    }
}
