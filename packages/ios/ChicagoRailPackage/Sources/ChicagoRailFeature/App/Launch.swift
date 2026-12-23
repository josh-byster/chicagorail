import ChicagoRailFixtures
import ChicagoRailKit
import Foundation

/// How the app was started. Normally with the real API, clock and saved places; UI tests start it with
/// `-fixtures YES` for recorded answers from one moment and an empty memory, and with these:
///
/// - `-saved YES`: a trip and two stations are already saved
/// - `-offline YES`: nothing answers
/// - `-open <link>`: as if the link had been tapped
/// - `-appearance dark`: the setting itself, which is a user default
@MainActor
struct Launch {
    let api: RailAPI
    let saved: SavedPlaces
    let locator: Locator
    let link: RailLink?

    static func fromArguments() -> Launch {
        let arguments = UserDefaults.standard
        guard arguments.bool(forKey: "fixtures") else {
            return Launch(api: RailAPI(), saved: SavedPlaces(), locator: Locator(), link: nil)
        }
        let saved = SavedPlaces(SavedStore(MemoryStore(), old: MemoryStore()))
        if arguments.bool(forKey: "saved") { save(into: saved) }
        return Launch(
            api: RailAPI(transport: FixtureTransport(isOffline: arguments.bool(forKey: "offline")), clock: Fixtures.clock),
            saved: saved,
            // Downtown, by Union Station
            locator: Locator(fixed: Coordinate(latitude: 41.8790, longitude: -87.6390)),
            link: arguments.string(forKey: "open").flatMap(URL.init(string:)).flatMap(RailLink.init)
        )
    }

    private static func save(into saved: SavedPlaces) {
        let stations = Dictionary(uniqueKeysWithValues: Station.bundled.map { ($0.id, $0) })
        guard let naperville = stations[Fixtures.naperville], let union = stations[Fixtures.unionStation],
              let clarkLake = stations[Fixtures.clarkLake] else { return }
        saved.toggle(clarkLake)
        saved.toggle(naperville)
        saved.toggle(SavedTrip(from: SavedStation(union), to: SavedStation(naperville)))
    }
}
