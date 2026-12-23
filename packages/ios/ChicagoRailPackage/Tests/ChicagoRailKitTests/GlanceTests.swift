import ChicagoRailFixtures
@testable import ChicagoRailKit
import Foundation
import Testing

private let now = at("2026-11-27T17:00:00-06:00")
private let belmont = GlancePlace.station(GlanceStation(id: "41320", name: "Belmont"))
private func minutes(_ minutes: Double) -> String { now.adding(minutes: minutes).formatted(.iso8601) }
private func live(_ time: String) -> String { realtime("on_time", delay: 0, predicted: time) }

private func glance(_ events: String..., place: GlancePlace = belmont, age: Double = 0) async throws -> Glance {
    let body = #"{"stop":\#(stationJSON),"events":[\#(events.joined(separator: ","))],"window":{},"alerts":[],\#(answerJSON)}"#
    let board = try await RailAPI(transport: StubTransport(body)).board(at: "41320")
    return Glance(
        place: place, trains: board.departures.map(GlanceTrain.init), isLive: true,
        generatedAt: now.adding(minutes: -age)
    )
}

private let places = (
    naperville: GlancePlace.station(GlanceStation(id: "NAPERVILLE", name: "Naperville")),
    clarkLake: GlancePlace.station(GlanceStation(id: "40380", name: "Clark/Lake")),
    home: GlancePlace.trip(
        from: GlanceStation(id: "CUS", name: "Chicago Union Station"), to: GlanceStation(id: "NAPERVILLE", name: "Naperville")
    )
)

private func rows(_ entry: GlanceEntry?) -> [GlanceRow] {
    if case .trains(let moment, _) = entry?.content { moment.rows } else { [] }
}

private func freshness(_ entry: GlanceEntry?) -> String? {
    if case .trains(let moment, _) = entry?.content { moment.freshness.label } else { nil }
}

@Suite struct GlanceMomentTests {
    @Test func anLStationCountsDownByLineAndPlace() async throws {
        let glance = try await glance(
            event("1", to: "Howard", minutes(2.5), live(minutes(2.5))), event("2", to: "95th", minutes(4)),
            event("3", to: "Howard", minutes(9)), event("4", to: "Howard", minutes(200))
        )
        let rows = glance.moment(at: now, showing: .board(8)).rows
        #expect(rows.map(\.train.destination) == ["95th", "Howard"])
        #expect(rows.map(\.wait.text) == ["4 min", "2 min"])
        #expect(rows.map(\.then) == [nil, "then 9 min"])
        #expect(rows.map(\.isLiveNow) == [false, true])
        #expect(rows.allSatisfy { $0.status == nil })
        // With room for one, the one that's next
        #expect(glance.moment(at: now, showing: .board(1)).rows.map(\.train.destination) == ["Howard"])
    }

    @Test func aMetraStationShowsTheNextTrainEachWay() async throws {
        let timeline = await loader().timeline(for: places.naperville, showing: .running(2))
        let shown = rows(timeline.entries.first)
        #expect(Set(shown.map(\.train.direction)) == [.inbound, .outbound])
        #expect(shown.allSatisfy { !$0.train.timing.isOff })
        let one = await loader().timeline(
            for: .station(GlanceStation(id: "NAPERVILLE", name: "Naperville"), direction: .inbound), showing: .running(2)
        )
        #expect(rows(one.entries.first).map(\.train.direction) == [.inbound, .inbound])
    }

    @Test func canceledTrainsStayOnTheBoard() async throws {
        let timeline = await loader().timeline(for: places.naperville, showing: .board(40))
        let canceled = try #require(rows(timeline.entries.first).first { $0.train.run == Fixtures.canceledTrain })
        #expect(canceled.status == .canceled)
        #expect(canceled.wait.text.hasSuffix("PM"))
    }

    @Test func aTripSaysWhenItsNextTrainIsCanceled() async throws {
        let timeline = await loader(at: at("2026-12-23T17:15:00-06:00")).timeline(for: places.home, showing: .running(1))
        guard case .trains(let moment, _) = try #require(timeline.entries.first).content else { Issue.record("no trains"); return }
        #expect(moment.missed?.train.run == Fixtures.canceledTrain)
        #expect(moment.rows.map(\.train.run.tripID) == ["BNSF_BN1269_V2_B"])
        #expect(moment.rows.first?.train.arrival != nil)
    }

    @Test func moreThanAnHourOffItIsATime() async throws {
        let far = try await glance(event("1", minutes(61)), event("2", to: "Loop", minutes(60)), event("3", to: "Z", minutes(600)))
        let rows = far.moment(at: now, showing: .board(3)).rows
        #expect(rows.map(\.wait.phrase) == ["at 6:01 PM", "in 60 min", "tomorrow at 3:00 AM"])
        #expect(rows.last?.clock == "Tomorrow 3:00 AM")
    }

    /// An hour without a new answer: a prediction for an L train is worth nothing by then, a timetable still is
    @Test func liveWordRunsOut() async throws {
        let old = try await glance(
            event("1", minutes(5), live(minutes(5))), event("2", to: "Loop", minutes(6)),
            event("3", on: "BNSF", to: "Aurora", minutes(1), realtime("late", delay: 600, predicted: minutes(11))),
            event("4", on: "BNSF", to: "Aurora", minutes(8), realtime("late", delay: 600, predicted: minutes(18))),
            place: places.naperville, age: 58
        )
        #expect(old.moment(at: now, showing: .board(9)).rows.count == 4)
        let later = old.moment(at: now.adding(minutes: 3), showing: .board(9))
        #expect(later.rows.map(\.train.run.tripID) == ["2", "4"])
        #expect(later.rows.map(\.wait.text) == ["3 min", "5 min"])
        #expect(later.rows.last?.status == .scheduled)
        #expect(later.freshness.label == "As of 4:02 PM")
    }
}

@Suite struct GlanceTimelineTests {
    @Test func hasAnEntryEachTimeAWaitChanges() async throws {
        let timeline = GlanceTimeline(
            try await glance(event("1", minutes(3.5)), event("2", minutes(60))), place: belmont, now: now, showing: .board(4)
        )
        #expect(timeline.entries.prefix(5).map { rows($0)[0].wait.text } == ["3 min", "2 min", "1 min", "Due", "56 min"])
        #expect(timeline.entries.map(\.date) == timeline.entries.map(\.date).sorted())
        for (entry, next) in zip(timeline.entries, timeline.entries.dropFirst()) {
            #expect(entry.content != next.content)
        }
    }

    /// The rule everything hangs on: a rider is never told there's longer than there is, nor much less
    @Test func neverOverstatesAWait() async throws {
        for (place, choice) in [(places.clarkLake, GlanceChoice.board(8)), (places.naperville, .board(7)), (places.home, .running(3))] {
            let timeline = await loader().timeline(for: place, showing: choice)
            #expect(timeline.entries.count > 20)
            #expect(timeline.entries.count < 200)
            for (entry, next) in zip(timeline.entries, timeline.entries.dropFirst()) {
                for row in rows(entry) {
                    guard case .minutes(let shown) = row.wait else { continue }
                    // From when it's drawn until it's drawn over
                    let atFirst = row.train.timing.expected.timeIntervalSince(entry.date) / 60
                    let atLast = row.train.timing.expected.timeIntervalSince(next.date) / 60
                    #expect(Double(shown) <= atLast + 0.001)
                    #expect(atFirst < Double(shown) + 1.51)
                }
            }
        }
    }

    @Test func endsWithTimesThatCantGoWrong() async throws {
        let timeline = await loader().timeline(for: places.clarkLake, showing: .board(8))
        let last = try #require(timeline.entries.last)
        #expect(last.date > Fixtures.now.adding(minutes: 45))
        #expect(!rows(last).isEmpty)
        for row in rows(last) {
            #expect(row.then == nil && !row.isLiveNow)
            guard case .clock = row.wait else { Issue.record("a wait: \(row.wait)"); return }
        }
    }

    /// The API gives a hundred trains at most, and Clark/Lake can have more than that in 90 minutes
    @Test func stopsCountingWhileItStillKnowsEveryRow() async throws {
        let glance = try await glance(event("1", minutes(5)), event("2", minutes(50)))
        let cut = Glance(place: belmont, trains: glance.trains, isLive: true, generatedAt: now, isCut: true)
        let last = try #require(GlanceTimeline(cut, place: belmont, now: now, showing: .board(2)).entries.last)
        #expect(last.date == now.adding(minutes: 40))
        #expect(rows(last).map(\.wait.text) == ["5:50 PM"])
    }

    @Test func saysHowOldItIsAfterFiveMinutes() async throws {
        let timeline = await loader().timeline(for: places.clarkLake, showing: .board(8))
        #expect(freshness(timeline.entries.first) == "Live")
        let later = timeline.entries.last { $0.date <= Fixtures.now.adding(minutes: 6) }
        #expect(freshness(later) == "As of 5:09 PM")
        #expect(rows(later).allSatisfy { !$0.isLiveNow })
        let howard = GlancePlace.station(GlanceStation(id: "40900", name: "Howard"))
        #expect(freshness(await loader().timeline(for: howard, showing: .board(2)).entries.first) == "Scheduled")
    }

    @Test func asksAgainWhenItMatters() async throws {
        func wait(_ glance: Glance) -> Double {
            GlanceTimeline(glance, place: belmont, now: now, showing: .board(4)).refreshAt.timeIntervalSince(now) / 60
        }
        #expect(wait(try await glance(event("1", minutes(4)))) == 20)
        #expect(wait(try await glance(event("1", minutes(100)))) == 60)
        #expect(wait(try await glance(event("1", minutes(300)))) == 180)
        #expect(wait(try await glance()) == 180)
    }
}

@Suite struct GlanceLoaderTests {
    @Test func suggestsRecentStationsThenTheBusiest() {
        let recents = Data(#"[{"id":"NAPERVILLE","name":"Naperville","lineIDs":[]},{"id":"CUS"},{"id":"GONE"}]"#.utf8)
        #expect(Station.suggested(recents: recents).map(\.id).prefix(3) == ["NAPERVILLE", "CUS", "OTC"])
        #expect(Station.suggested(recents: nil).count == 7)
    }

    @Test func withoutAnAnswerItKeepsTheLastOne() async throws {
        let cache = MemoryCache()
        _ = await loader(cache: cache).timeline(for: places.home, showing: .running(3))
        let later = Fixtures.now.adding(minutes: 30)
        let offline = await loader(at: later, isOffline: true, cache: cache).timeline(for: places.home, showing: .running(3))
        guard case .trains(let moment, let isOffline) = try #require(offline.entries.first).content else {
            Issue.record("nothing kept"); return
        }
        #expect(isOffline)
        #expect(moment.freshness.label == "As of 5:09 PM")
        #expect(moment.rows.allSatisfy { $0.train.timing.expected > later.adding(minutes: -1) })
        #expect(offline.refreshAt == later.adding(minutes: 15))
    }

    @Test func withNothingKeptItSaysWhy() async throws {
        let offline = await loader(isOffline: true).timeline(for: places.home, showing: .running(3))
        #expect(offline.entries.map(\.content) == [.problem(.offline)])
        #expect(await loader().timeline(for: nil, showing: .running(3)).entries.map(\.content) == [.nothingPicked])
    }

    /// Late in the evening the next train is tomorrow's
    @Test func looksToTomorrowWhenTodayIsNearlyOver() async throws {
        let transport = StubTransport { url in
            let isTomorrow = url.absoluteString.contains("2026-11-28")
            let trains = isTomorrow ? event("2", "2026-11-28T05:02:00-06:00", day: "2026-11-28") : event("1", minutes(4))
            return TransportResponse(status: 200, body: Data(#"{"stop":\#(stationJSON),"events":[\#(trains)],"alerts":[],\#(answerJSON)}"#.utf8))
        }
        let loader = GlanceLoader(api: RailAPI(transport: transport, clock: .fixed(now)), cache: MemoryCache())
        let timeline = await loader.timeline(for: belmont, showing: .board(3))
        #expect(rows(timeline.entries.first).map(\.wait.text) == ["4 min"])
        #expect(rows(timeline.entries.last).map(\.clock) == ["Tomorrow 5:02 AM"])
    }

    @Test func aTrainSurvivesBeingKept() async throws {
        let glance = try await glance(event("1", on: "BNSF", minutes(4), realtime("late", delay: 240, predicted: minutes(8))))
        #expect(try JSONDecoder().decode(Glance.self, from: JSONEncoder().encode(glance)) == glance)
    }
}

private func loader(
    at date: Date = Fixtures.now, isOffline: Bool = false, cache: any GlanceCache = MemoryCache()
) -> GlanceLoader {
    GlanceLoader(api: RailAPI(transport: FixtureTransport(isOffline: isOffline), clock: .fixed(date)), cache: cache)
}

private final class MemoryCache: GlanceCache, @unchecked Sendable {
    private let lock = NSLock()
    private var values: [String: Data] = [:]

    func data(forKey key: String) -> Data? { lock.withLock { values[key] } }
    func set(_ data: Data, forKey key: String) { lock.withLock { values[key] = data } }
}
