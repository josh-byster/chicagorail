import ChicagoRailKit
import Foundation
import Testing

private let liveURL = ProcessInfo.processInfo.environment["RAIL_API"].flatMap(URL.init(string:))

/// Against a running API: `RAIL_API=https://api.chicagorail.app/v1 swift test --filter LiveTests`
@Suite(.enabled(if: liveURL != nil, "RAIL_API isn't set"))
struct LiveTests {
    @Test(arguments: Agency.allCases)
    func answersAreReadable(agency: Agency) async throws {
        let api = RailAPI(baseURL: try #require(liveURL))
        #expect(try await !api.lines(agency).isEmpty)
        #expect(try await api.stations().count { $0.isL == (agency == .cta) } > 100)
        #expect(try await !api.stations(near: Coordinate(latitude: 41.88, longitude: -87.63)).isEmpty)
        #expect(try await !api.stops(onLine: agency == .metra ? "BNSF" : "Red").patterns.isEmpty)
        _ = try await api.alerts(agency)
        for vehicle in try await api.vehicles(agency).vehicles.prefix(20) {
            #expect(try await api.train(vehicle.id).id == vehicle.id)
        }
        let (from, to) = agency == .metra ? ("CUS", "NAPERVILLE") : ("40890", "40380")
        let tomorrow = ServiceDay(containing: .now).adding(days: 1)
        #expect(try await api.destinations(from: from, day: tomorrow).contains { $0.id == to })
        #expect(try await !api.trips(from: from, to: to, day: tomorrow).trips.isEmpty)
        #expect(try await !api.board(at: from, day: tomorrow).departures.isEmpty)
        _ = try await api.board(at: from)
        _ = try await api.tripsUnderway(from: from, to: to)
        await #expect(throws: RailError.notFound(.station)) { try await api.station("NOPE") }
    }
}
