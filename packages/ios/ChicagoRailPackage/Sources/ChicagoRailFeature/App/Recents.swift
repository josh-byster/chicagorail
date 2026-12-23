import ChicagoRailKit
import Foundation
import Observation

/// The stations looked up lately, latest first, for search to offer
@MainActor
@Observable
final class Recents {
    private(set) var stationIDs: [String]

    private static let kept = 5
    private static let key = "recentStations"
    /// Nil to forget them when the app closes
    @ObservationIgnored private let defaults: UserDefaults?

    init(_ defaults: UserDefaults? = .standard) {
        self.defaults = defaults
        stationIDs = defaults?.stringArray(forKey: Self.key) ?? []
    }

    func add(_ station: Station) {
        stationIDs = Array(([station.id] + stationIDs.filter { $0 != station.id }).prefix(Self.kept))
        defaults?.set(stationIDs, forKey: Self.key)
    }
}
