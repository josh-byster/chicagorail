import ChicagoRailFixtures
@testable import ChicagoRailKit
import Foundation
import Testing
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

@Suite struct RequestTests {
    /// 11:30 PM on the 27th in Chicago
    private let clock = RailClock.fixed(at("2026-11-28T05:30:00Z"))

    private func asked(_ ask: (RailAPI) async throws -> some Any) async -> [String] {
        let transport = StubTransport("{}")
        _ = try? await ask(RailAPI(transport: transport, clock: clock))
        return transport.requests.sorted()
    }

    @Test func todayIsChicagos() async throws {
        let friday = try #require(ServiceDay(rawValue: "2026-11-30"))
        #expect(await asked { try await $0.board(at: "CUS") } == ["/v1/stops/CUS/departures?service_date=2026-11-27"])
        #expect(await asked { try await $0.board(at: "CUS", day: friday) } == ["/v1/stops/CUS/departures?service_date=2026-11-30"])
        #expect(await asked { try await $0.destinations(from: "CUS") }
            == ["/v1/stops/CUS/reachable?role=origin&service_date=2026-11-27"])
    }

    @Test func theLsBoardsAreOnlyItsNextTrains() async throws {
        #expect(await asked { try await $0.board(at: "40380") } == ["/v1/stops/40380/departures?limit=100&service_date=2026-11-27"])
        #expect(await asked { try await $0.trips(from: "40890", to: "40380") }
            == ["/v1/trips?destination=40380&limit=50&origin=40890&service_date=2026-11-27"])
        #expect(await asked { try await $0.board(at: "CUS", limit: 5) } == ["/v1/stops/CUS/departures?limit=5&service_date=2026-11-27"])
    }

    @Test func underwayLooksBackFourHours() async {
        #expect(await asked { try await $0.tripsUnderway(from: "CUS", to: "AURORA") }
            == ["/v1/trips?after=2026-11-28T01%3A30%3A00Z&before=2026-11-28T05%3A30%3A00Z&destination=AURORA&limit=50&origin=CUS"])
    }

    @Test func idsAreEscaped() async throws {
        let run = RunID(tripID: "a/b ?+", day: try #require(ServiceDay(rawValue: "2026-11-27")))
        #expect(await asked { try await $0.train(run) } == ["/v1/trips/a%2Fb%20%3F%2B/2026-11-27"])
        #expect(await asked { try await $0.stations(.cta, matching: "clark & lake") } == ["/v1/stops?agency=cta&q=clark%20%26%20lake"])
    }

    @Test func stationsNearbyAreBothRailroadsNearestFirst() async throws {
        let found = try await api.stations(near: Coordinate(latitude: 41.8786, longitude: -87.64), limit: 6)
        #expect(found.count == 6)
        #expect(found.first?.id == "CUS")
        #expect(found.contains { $0.isL })
        #expect(found.compactMap(\.distanceMeters) == found.compactMap(\.distanceMeters).sorted())
    }

    @Test func metrasStationsDontWaitOnTheLs() async throws {
        let body = #"{"stops":[\#(stationJSON)]}"#
        let transport = StubTransport { url in
            let isL = url.query()?.contains("agency=cta") == true
            return TransportResponse(status: isL ? 500 : 200, body: Data(body.utf8))
        }
        #expect(try await RailAPI(transport: transport).stations().count == 1)
    }
}

@Suite struct ErrorTests {
    private func error(status: Int, _ body: String) async -> RailError? {
        await #expect(throws: RailError.self) {
            try await RailAPI(transport: StubTransport(status: status, body)).station("NOPE")
        }
    }

    private func problem(_ slug: String) -> String {
        #"{"type":"https://api.chicagorail.app/problems/\#(slug)","status":404,"title":"Not found","extra":1}"#
    }

    @Test func problemsAreTyped() async {
        #expect(await error(status: 404, problem("stop-not-found")) == .notFound(.station))
        #expect(await error(status: 404, problem("route-not-found")) == .notFound(.line))
        #expect(await error(status: 404, problem("trip-not-found")) == .notFound(.train))
        #expect(await error(status: 404, problem("trip-not-running")) == .notFound(.trainThatDay))
        #expect(await error(status: 502, "<html>Bad gateway</html>") == .server)
        #expect(await error(status: 429, "") == .server)
        #expect(await error(status: 400, #"{"type":"about:blank"}"#) == .unexpected)
        #expect(await error(status: 200, "{}") == .unexpected)
    }

    @Test func offlineIsToldFromUnreachable() async {
        func error(_ code: URLError.Code) async -> RailError? {
            await #expect(throws: RailError.self) {
                try await RailAPI(transport: StubTransport { _ in throw URLError(code) }).station("CUS")
            }
        }
        #expect(await error(.notConnectedToInternet) == .offline)
        #expect(await error(.timedOut) == .unreachable)
        #expect(await error(.cannotFindHost) == .unreachable)
        await #expect(throws: RailError.offline) {
            try await RailAPI(transport: FixtureTransport(isOffline: true)).alerts(.metra)
        }
    }

    @Test func messagesAreForRiders() {
        #expect(RailError.offline.localizedDescription == RailError.offline.message)
        #expect(RailError.offline.canRetry)
        #expect(!RailError.notFound(.train).canRetry)
    }

    @Test func aCancelledTaskIsNotAnError() async {
        let slow = RailAPI(transport: FixtureTransport(delay: .seconds(30)), clock: Fixtures.clock)
        let task = Task { try await slow.stations() }
        task.cancel()
        await #expect(throws: CancellationError.self) { try await task.value }
        await #expect(throws: CancellationError.self) {
            try await RailAPI(transport: StubTransport { _ in throw URLError(.cancelled) }).station("CUS")
        }
    }
}

@Suite struct FixtureTests {
    @Test func everythingTheAppAsksForIsThere() async throws {
        for agency in Agency.allCases {
            #expect(try await !api.lines(agency).isEmpty)
            #expect(try await !api.vehicles(agency).vehicles.isEmpty)
            #expect(try await !api.alerts(agency).alerts.isEmpty)
        }
        #expect(try await api.stations().count == Station.bundled.count)
        for id in Fixtures.boards {
            #expect(try await !api.board(at: id).upcoming(now: Fixtures.now).isEmpty)
        }
        let trains = [
            Fixtures.lateTrain, Fixtures.earlyTrain, Fixtures.canceledTrain, Fixtures.nextTrain, Fixtures.shortenedTrain,
            Fixtures.brownLineTrain,
        ] + Fixtures.blueLineTrains
        for run in trains {
            #expect(try await api.train(run).id == run)
        }
        #expect(try await api.stops(onLine: "BNSF").patterns.isEmpty == false)
        #expect(try await api.stops(onLine: "Blue").line.isL)
        #expect(try await api.trips(from: "NAPERVILLE", to: "CUS").next(now: Fixtures.now) != nil)
        #expect(try await api.trips(from: "40890", to: "40380").trips.allSatisfy { $0.line.id == "Blue" })
        // Tomorrow starts with tonight's last train, after midnight
        let tomorrow = Fixtures.day.adding(days: 1)
        let days = try await api.trips(from: "CUS", to: "NAPERVILLE", day: tomorrow).trips.map(\.day)
        #expect(days.first == Fixtures.day && days.last == tomorrow)
        #expect(try await api.alerts(.metra).trainChanges == 1)
    }

    @Test func whatWasntRecordedIsEmptyOrNotFound() async throws {
        #expect(try await api.board(at: "GENEVA").departures.isEmpty)
        #expect(try await api.board(at: "GENEVA").station.name == "Geneva")
        #expect(try await api.trips(from: "GENEVA", to: "CUS").trips.isEmpty)
        #expect(try await api.destinations(from: "GENEVA").contains { $0.id == "OTC" })
        #expect(try await api.destinations(from: "CUS").contains { $0.id == "NAPERVILLE" })
        #expect(try await api.stations(onLine: "Y").allSatisfy { $0.isL })
        #expect(try await api.station("OTC").aliases.contains("Ogilvie"))
        await #expect(throws: RailError.notFound(.train)) { try await api.train(tripID: "NOPE") }
    }
}

@Suite struct LinkTests {
    @Test func areTheWebsites() throws {
        let day = try #require(ServiceDay(rawValue: "2026-11-27"))
        let links: [(RailLink, String)] = [
            (.station("NAPERVILLE"), "?from=NAPERVILLE"),
            (.trip(from: "CUS", to: "59TH-UP", day: day), "?from=CUS&to=59TH-UP&date=2026-11-27"),
            (.train(RunID(tripID: "BNSF_BN1200_V1_A", day: day)), "?train=BNSF_BN1200_V1_A&service_date=2026-11-27"),
            (.train(tripID: "93282622127", day: nil), "?train=93282622127"),
        ]
        for (link, query) in links {
            #expect(link.url.absoluteString == "https://chicagorail.app/\(query)")
            #expect(RailLink(link.url) == link)
        }
    }

    @Test func othersOpenNothing() throws {
        #expect(RailLink(try #require(URL(string: "https://chicagorail.app/"))) == nil)
        #expect(RailLink(try #require(URL(string: "https://chicagorail.app/?view=live&from="))) == nil)
        #expect(RailLink(try #require(URL(string: "https://chicagorail.app/?from=CUS&date=soon"))) == .station("CUS"))
    }
}
