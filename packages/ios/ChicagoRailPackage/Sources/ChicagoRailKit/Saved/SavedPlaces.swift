import Foundation
import Observation

/// What a rider saved, for screens to watch: changes are written at once.
///
///     @State private var saved = SavedPlaces()
///     saved.toggle(station)
///
/// After a change, tell the widgets: `WidgetCenter.shared.reloadAllTimelines()`.
@MainActor
@Observable
public final class SavedPlaces {
    public private(set) var stations: [SavedStation]
    public private(set) var trips: [SavedTrip]
    public private(set) var recents: [SavedStation]

    private static let recentsKept = 5
    @ObservationIgnored private let store: SavedStore

    public init(_ store: SavedStore = SavedStore()) {
        self.store = store
        stations = store.stations
        trips = store.trips
        recents = store.recents
    }

    // MARK: Stations

    public func isSaved(_ station: some StationNamed) -> Bool {
        stations.contains { $0.id == station.id }
    }

    /// Saves a station at the top of the list, or stops saving it
    public func toggle(_ station: Station) {
        if isSaved(station) { removeStation(station.id) } else { stations.insert(SavedStation(station), at: 0) }
        store.stations = stations
    }

    public func removeStation(_ id: String) {
        stations.removeAll { $0.id == id }
        store.stations = stations
    }

    /// As `.onMove` gives them
    public func moveStations(fromOffsets source: IndexSet, toOffset destination: Int) {
        stations = moved(stations, source, destination)
        store.stations = stations
    }

    // MARK: Trips

    public func isSaved(_ trip: SavedTrip.ID) -> Bool {
        trips.contains { $0.id == trip }
    }

    public func toggle(_ trip: SavedTrip) {
        if isSaved(trip.id) { removeTrip(trip.id) } else { trips.insert(trip, at: 0) }
        store.trips = trips
    }

    public func removeTrip(_ id: SavedTrip.ID) {
        trips.removeAll { $0.id == id }
        store.trips = trips
    }

    public func moveTrips(fromOffsets source: IndexSet, toOffset destination: Int) {
        trips = moved(trips, source, destination)
        store.trips = trips
    }

    // MARK: Recents

    /// Remembers a station someone picked, forgetting the oldest past five
    public func visited(_ station: Station) {
        recents = Array(([SavedStation(station)] + recents.filter { $0.id != station.id }).prefix(Self.recentsKept))
        store.recents = recents
    }

    public func clearRecents() {
        recents = []
        store.recents = []
    }

    // MARK: -

    /// Brings names and lines up to date once the station list has loaded. Stations saved by older versions of the
    /// app get their lines this way; ones no longer in the schedule are kept as they were.
    public func update(from all: [Station]) {
        let current = Dictionary(all.map { ($0.id, SavedStation($0)) }) { first, _ in first }
        func fresh(_ station: SavedStation) -> SavedStation { current[station.id] ?? station }
        let new = (
            stations: stations.map(fresh), recents: recents.map(fresh),
            trips: trips.map { SavedTrip(from: fresh($0.origin), to: fresh($0.destination)) }
        )
        if new.stations != stations { stations = new.stations; store.stations = stations }
        if new.recents != recents { recents = new.recents; store.recents = recents }
        if new.trips != trips { trips = new.trips; store.trips = trips }
    }

    /// `Array.move(fromOffsets:toOffset:)` is SwiftUI's
    private func moved<Item>(_ items: [Item], _ source: IndexSet, _ destination: Int) -> [Item] {
        let taken = source.map { items[$0] }
        let before = items.indices.filter { $0 < destination && !source.contains($0) }.map { items[$0] }
        let after = items.indices.filter { $0 >= destination && !source.contains($0) }.map { items[$0] }
        return before + taken + after
    }
}
