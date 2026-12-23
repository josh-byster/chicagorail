import ChicagoRailFixtures
@testable import ChicagoRailKit
import Foundation
import Testing

@Suite struct HeadlineTests {
    @Test func figures() {
        #expect(Figure("4 min").unit == "min")
        #expect(Figure("Due").unit == nil)
        let timing = Timing(scheduled: at("2026-12-23T18:30:00-06:00"))
        #expect(timing.figure(now: at("2026-12-23T18:26:10-06:00")).text == "3 min")
        #expect(timing.figure(now: at("2026-12-23T18:30:20-06:00")).text == "Now")
        #expect(timing.figure(now: at("2026-12-23T17:20:00-06:00")).text == "6:30 PM")
    }

    @Test func whatHappensNext() async throws {
        let late = try await api.train(Fixtures.lateTrain)
        let next = try #require(late.nextStop)
        #expect(late.headline(now: Fixtures.now).station == next.station)
        #expect(["Next stop", "Arriving"].contains(late.headline(now: Fixtures.now).label))
        #expect(!late.isOver)

        let waiting = try await api.train(Fixtures.nextTrain)
        #expect(waiting.headline(now: Fixtures.now).label == "Leaves")
        #expect(waiting.foldedStops == 0)

        let canceled = try await api.train(Fixtures.canceledTrain)
        #expect(canceled.headline(now: Fixtures.now) == Headline(label: "This train", station: nil, figure: Figure("Canceled")))
        #expect(canceled.isOver)
    }

    @Test func readsLikeSentences() async throws {
        let board = try await api.board(at: Fixtures.naperville)
        #expect(board.departures.contains {
            $0.spoken(now: Fixtures.now) == "Train 1251 to Aurora, BNSF, 5:40 PM, in 31 minutes, 22 minutes late, scheduled 5:18 PM"
        })
        let run = try await api.train(Fixtures.lateTrain)
        #expect(run.stops.indices.contains { run.spoken($0) == "Naperville, 5:40 PM, scheduled 5:18 PM" })
        let trips = try await api.trips(from: "CUS", to: "NAPERVILLE")
        #expect(trips.trips[0].spoken(now: Fixtures.now).hasPrefix("Train 1265, departs 5:12 PM, in 3 minutes, 2 minutes late, scheduled 5:10 PM, arrives"))
        #expect(trips.trips[1].spoken(now: Fixtures.now) == "Train 1267, departs 5:20 PM, canceled")
        #expect(Wait(until: Fixtures.now.adding(minutes: 61), now: Fixtures.now).spoken == "in 1 hour 1 minute")
        // The L is never said to be late, or on time
        let l = try await api.board(at: Fixtures.clarkLake)
        #expect(l.departures.allSatisfy { !$0.spoken(now: Fixtures.now).contains("late") })
    }
}
