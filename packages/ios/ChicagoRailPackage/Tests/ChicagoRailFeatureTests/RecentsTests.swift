@testable import ChicagoRailFeature
import ChicagoRailKit
import Foundation
import Testing

@MainActor
@Test func recentStationsAreKeptLatestFirst() throws {
    let suite = "recents-test"
    let defaults = try #require(UserDefaults(suiteName: suite))
    defer { defaults.removePersistentDomain(forName: suite) }
    let recents = Recents(defaults)
    let stations = Array(Station.bundled.prefix(6))
    for station in stations + [stations[3]] { recents.add(station) }
    #expect(Recents(defaults).stationIDs == [3, 5, 4, 2, 1].map { stations[$0].id })
}
