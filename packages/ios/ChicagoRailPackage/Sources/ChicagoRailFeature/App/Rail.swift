import ChicagoRailKit
import Observation
import SwiftUI

/// What the whole app shares: the API, the stations, the ones looked up lately, and the trains out there now.
@MainActor
@Observable
final class Rail {
    let api: RailAPI
    let recents: Recents
    let locator: Locator
    /// The train on the Lock Screen
    let follower: TrainFollower

    /// Metra's first, then the L's
    private(set) var allStations = Station.bundled
    private(set) var stations = Rail.byID(Station.bundled)
    let metraTrains = Live<VehicleList>()
    let lTrains = Live<VehicleList>()
    let metraAlerts = Live<AlertList>()
    let lAlerts = Live<AlertList>()

    init(_ launch: Launch) {
        api = launch.api
        recents = launch.recents
        locator = launch.locator
        follower = TrainFollower(api: launch.api)
    }

    var now: Date { api.clock.now }
    var today: ServiceDay { ServiceDay(containing: now) }

    /// A train as it last reported itself
    func vehicle(_ run: RunID) -> Vehicle? {
        let all = (metraTrains.answer?.vehicles ?? []) + (lTrains.answer?.vehicles ?? [])
        return all.first { $0.id == run }
    }

    /// Nothing new has been heard for so long that its trains have moved on
    func isOld(_ trains: Live<VehicleList>) -> Bool {
        // Counted, so that this is looked at again each time there's no answer
        trains.failures > 0 && trains.answer?.isStale(now: now) == true
    }

    /// Keeps the trains and alerts current, for as long as the task calling it runs
    func keepCurrent() async {
        let api = api
        async let metra: Void = metraTrains.keep("trains", every: RailAPI.Refresh.vehicles, from: api) { try await $0.vehicles(.metra) }
        async let l: Void = lTrains.keep("trains", every: RailAPI.Refresh.vehicles, from: api) { try await $0.vehicles(.cta) }
        async let metraNews: Void = metraAlerts.keep("alerts", every: RailAPI.Refresh.alerts, from: api) { try await $0.alerts(.metra) }
        async let lNews: Void = lAlerts.keep("alerts", every: RailAPI.Refresh.alerts, from: api) { try await $0.alerts(.cta) }
        async let names: Void = updateStations()
        _ = await (metra, l, metraNews, lNews, names)
    }

    /// The app comes with every station, so this only matters when the schedule has changed since
    private func updateStations() async {
        guard let current = try? await api.stations(), !current.isEmpty else { return }
        if current != allStations {
            allStations = current
            stations = Self.byID(current)
        }
    }

    private static func byID(_ stations: [Station]) -> [String: Station] {
        Dictionary(stations.map { ($0.id, $0) }) { first, _ in first }
    }
}
