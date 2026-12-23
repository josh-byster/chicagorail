import ChicagoRailKit
import Foundation
import Observation

/// The stations looked up lately, latest first, for search and the widgets' settings to offer
@MainActor
@Observable
final class Recents {
    private(set) var stationIDs: [String]

    private static let kept = 5
    /// Nil to forget them when the app closes
    @ObservationIgnored private let defaults: UserDefaults?

    init(_ defaults: UserDefaults?) {
        self.defaults = defaults
        stationIDs = defaults?.stringArray(forKey: Station.recentsKey) ?? []
    }

    /// Where the widgets can read them, starting with what the app's first version kept to itself
    static func shared(_ group: UserDefaults? = UserDefaults(suiteName: "group.com.chicagorail.app"), old: UserDefaults = .standard) -> Recents {
        let defaults = group ?? old
        if defaults.stringArray(forKey: Station.recentsKey) == nil, let data = old.data(forKey: oldKey),
           let stops = try? JSONDecoder().decode([OldStop].self, from: data) {
            defaults.set(stops.map(\.stop_id), forKey: Station.recentsKey)
            old.removeObject(forKey: oldKey)
        }
        return Recents(defaults)
    }

    private static let oldKey = "chicagorail_recent_stops"
    private struct OldStop: Decodable { let stop_id: String }

    func add(_ station: Station) {
        stationIDs = Array(([station.id] + stationIDs.filter { $0 != station.id }).prefix(Self.kept))
        defaults?.set(stationIDs, forKey: Station.recentsKey)
    }
}
