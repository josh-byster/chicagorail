import ChicagoRailKit
import Foundation
import Testing

@MainActor
@Suite struct SavedTests {
    /// As the first version of the app wrote them
    private let favorites = Data(#"[{"stop_id":"CUS","stop_name":"Chicago Union Station","stop_desc":"","added_at":787400000.5},{"stop_id":"MAINST-DG","stop_name":" Downers Grove","stop_desc":" ","added_at":787300000}]"#.utf8)
    private let recents = Data(#"[{"stop_id":"NAPERVILLE","stop_name":"Naperville","stop_desc":"","stop_lat":41.77,"stop_lon":-88.14,"wheelchair_boarding":1}]"#.utf8)
    private let naperville = Station.bundled.first { $0.id == "NAPERVILLE" }!
    private let belmont = Station.bundled.first { $0.id == "41320" }!

    @Test func oldFavoritesAndRecentsSurvive() {
        let store = SavedStore(MemoryStore(["chicagorail_favorites": favorites]), old: MemoryStore(["chicagorail_recent_stops": recents]))
        let saved = SavedPlaces(store)
        #expect(saved.stations.map(\.id) == ["CUS", "MAINST-DG"])
        #expect(saved.stations.map(\.name) == ["Chicago Union Station", "Downers Grove"])
        #expect(saved.recents.map(\.id) == ["NAPERVILLE"])
        // They get their lines once the station list is in
        #expect(saved.stations[0].subtitle == "Metra")
        saved.update(from: Station.bundled)
        #expect(saved.stations[1].subtitle == "Metra · BNSF")
        #expect(SavedPlaces(store).stations == saved.stations)
    }

    @Test func removedOldFavoritesDontComeBack() {
        let values = MemoryStore(["chicagorail_favorites": favorites])
        let store = SavedStore(values, old: MemoryStore())
        let saved = SavedPlaces(store)
        saved.removeStation("CUS")
        saved.removeStation("MAINST-DG")
        #expect(SavedPlaces(store).stations.isEmpty)
        // The old list is still there for an old version of the app
        #expect(values.data(forKey: "chicagorail_favorites") == favorites)
    }

    /// The ids came from Metra's schedule, as the API's do
    @Test(arguments: ["CUS", "OTC", "MAINST-DG", "59TH-UP", "55-56-57TH", "179TH-SWS", "103RD-BEV", "35TH"])
    func oldFavoritesStillResolve(id: String) {
        #expect(Station.bundled.contains { $0.id == id })
    }

    @Test func aStationLeftOutOfTheScheduleIsKept() {
        let gone = Data(#"[{"stop_id":"GONE","stop_name":"Gone","stop_desc":"","added_at":0}]"#.utf8)
        let saved = SavedPlaces(SavedStore(MemoryStore(["chicagorail_favorites": gone]), old: MemoryStore()))
        saved.update(from: Station.bundled)
        #expect(saved.stations.map(\.name) == ["Gone"])
    }

    @Test func savesStationsAndTrips() {
        let store = SavedStore(MemoryStore(), old: MemoryStore())
        let saved = SavedPlaces(store)
        saved.toggle(naperville)
        saved.toggle(belmont)
        let trip = SavedTrip(from: SavedStation(naperville), to: SavedStation(id: "CUS", name: "Chicago Union Station"))
        saved.toggle(trip)
        #expect(saved.isSaved(naperville))
        #expect(saved.isSaved(SavedTrip.ID(from: "NAPERVILLE", to: "CUS")))
        #expect(!saved.isSaved(SavedTrip.ID(from: "CUS", to: "NAPERVILLE")))
        // What a widget reads
        #expect(store.stations.map(\.id) == ["41320", "NAPERVILLE"])
        #expect(store.trips == [trip])
        saved.toggle(belmont)
        saved.toggle(trip)
        #expect(store.stations.map(\.id) == ["NAPERVILLE"])
        #expect(store.trips.isEmpty)
    }

    @Test func movesAsAListDoes() {
        let saved = SavedPlaces(SavedStore(MemoryStore(), old: MemoryStore()))
        Station.bundled.prefix(4).reversed().forEach(saved.toggle)
        let ids = saved.stations.map(\.id)
        saved.moveStations(fromOffsets: [0], toOffset: 3)
        #expect(saved.stations.map(\.id) == [ids[1], ids[2], ids[0], ids[3]])
        saved.moveStations(fromOffsets: [2, 3], toOffset: 0)
        #expect(saved.stations.map(\.id) == [ids[0], ids[3], ids[1], ids[2]])
    }

    @Test func remembersTheLastFiveVisited() {
        let store = SavedStore(MemoryStore(), old: MemoryStore())
        let saved = SavedPlaces(store)
        Station.bundled.prefix(6).forEach(saved.visited)
        saved.visited(Station.bundled[3])
        #expect(store.recents.map(\.id) == [3, 5, 4, 2, 1].map { Station.bundled[$0].id })
    }

    @Test func oneUnreadableEntryDoesntCostTheRest() {
        let damaged = Data(#"[{"id":"CUS","name":"Union","lineIDs":[]},{"id":7},null]"#.utf8)
        let store = SavedStore(MemoryStore(["chicagorail.saved-stations": damaged]), old: MemoryStore())
        #expect(store.stations.map(\.id) == ["CUS"])
        #expect(SavedStore(MemoryStore(["chicagorail.saved-trips": Data("{nope".utf8)]), old: MemoryStore()).trips.isEmpty)
    }

    @Test func realDefaultsKeepThem() {
        let suite = "chicagorail.tests.\(UUID().uuidString)"
        defer { UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite) }
        SavedPlaces(SavedStore(DefaultsStore(suite: suite), old: MemoryStore())).toggle(naperville)
        #expect(SavedStore(DefaultsStore(suite: suite), old: MemoryStore()).stations.map(\.id) == ["NAPERVILLE"])
    }
}
