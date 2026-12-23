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

    init(_ defaults: UserDefaults? = UserDefaults(suiteName: "group.com.chicagorail.app")) {
        self.defaults = defaults
        stationIDs = defaults?.stringArray(forKey: Station.recentsKey) ?? []
    }

    func add(_ station: Station) {
        stationIDs = Array(([station.id] + stationIDs.filter { $0 != station.id }).prefix(Self.kept))
        defaults?.set(stationIDs, forKey: Station.recentsKey)
    }
}
