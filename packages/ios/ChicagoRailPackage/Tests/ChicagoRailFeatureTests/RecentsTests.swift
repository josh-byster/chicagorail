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

@MainActor
@Test func recentStationsOfTheFirstVersionAreMovedToTheGroup() throws {
    let group = try #require(UserDefaults(suiteName: "recents-test-group"))
    let old = try #require(UserDefaults(suiteName: "recents-test-old"))
    defer {
        group.removePersistentDomain(forName: "recents-test-group")
        old.removePersistentDomain(forName: "recents-test-old")
    }
    old.set(Data(#"[{"stop_id":"NAPERVILLE","stop_name":"Naperville"},{"stop_id":"CUS"}]"#.utf8), forKey: "chicagorail_recent_stops")
    #expect(Recents.shared(group, old: old).stationIDs == ["NAPERVILLE", "CUS"])
    #expect(group.stringArray(forKey: Station.recentsKey) == ["NAPERVILLE", "CUS"])
    #expect(old.data(forKey: "chicagorail_recent_stops") == nil)
    #expect(Recents.shared(nil, old: old).stationIDs == [])
}
