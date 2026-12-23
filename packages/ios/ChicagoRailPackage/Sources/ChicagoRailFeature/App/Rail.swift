import ChicagoRailKit
import Observation
import SwiftUI
import WidgetKit

/// What the whole app shares: the API, the stations, what the rider saved, and the trains out there now.
@MainActor
@Observable
final class Rail {
    let api: RailAPI
    let saved: SavedPlaces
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
        saved = launch.saved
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

    /// Keeps the trains and alerts current, for as long as the task calling it runs
    func keepCurrent() async {
        let api = api
        async let metra: Void = metraTrains.keep("trains", every: RailAPI.Refresh.vehicles) { try await api.vehicles(.metra) }
        async let l: Void = lTrains.keep("trains", every: RailAPI.Refresh.vehicles) { try await api.vehicles(.cta) }
        async let metraNews: Void = metraAlerts.keep("alerts", every: RailAPI.Refresh.alerts) { try await api.alerts(.metra) }
        async let lNews: Void = lAlerts.keep("alerts", every: RailAPI.Refresh.alerts) { try await api.alerts(.cta) }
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
        saved.update(from: current)
    }

    private static func byID(_ stations: [Station]) -> [String: Station] {
        Dictionary(stations.map { ($0.id, $0) }) { first, _ in first }
    }

    // MARK: Saving, which the widgets show too

    func toggle(_ station: Station) {
        saved.toggle(station)
        savedChanged()
    }

    func toggle(_ trip: SavedTrip) {
        saved.toggle(trip)
        savedChanged()
    }

    func savedChanged() { WidgetCenter.shared.reloadAllTimelines() }
}
