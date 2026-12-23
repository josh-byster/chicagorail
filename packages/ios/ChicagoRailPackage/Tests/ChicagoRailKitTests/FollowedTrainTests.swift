import ChicagoRailFixtures
@testable import ChicagoRailKit
import Foundation
import Testing

@Suite struct FollowedTrainTests {
    private func followed(
        _ id: RunID, from: String? = nil, to: String? = nil
    ) async throws -> (train: FollowedTrain, state: FollowedTrain.State) {
        let run = try await api.train(id)
        func stop(_ id: String?) throws -> TrainStop? {
            try id.map { id in try #require(run.stops.first { $0.station.id == id }) }
        }
        let train = FollowedTrain(run, boarding: try stop(from), exiting: try stop(to))
        return (train, try #require(train.state(run, now: Fixtures.now)))
    }

    @Test func countsToWhenItLeavesThenToWhereTheRiderGetsOff() async throws {
        let (train, state) = try await followed(Fixtures.nextTrain, from: "CUS", to: "NAPERVILLE")
        let waiting = train.moment(state, now: Fixtures.now)
        guard case .countdown(let leaves) = waiting.headline else { Issue.record("\(waiting)"); return }
        #expect(waiting.label == "Leaves Chicago Union Station")
        #expect(waiting.ride.leaves.expected == leaves)
        // No word since, and it's time: on to Naperville, by itself
        let stale = try #require(train.staleDate(state, now: Fixtures.now))
        let riding = train.moment(state, now: stale)
        #expect(riding.label == "Gets to Naperville")
        #expect(riding.headline == .countdown(to: waiting.ride.arrives.expected))
        #expect(riding.asOf == "As of 5:09 PM")
        #expect(riding.ride.progress == waiting.ride.progress)
        // And when that has passed too, no claim that it's there
        let due = train.moment(state, now: try #require(train.staleDate(state, now: stale)))
        #expect(due.headline == .words("Due"))
        #expect(due.nextStop == nil)
    }

    @Test func aTrainUnderwayCountsToItsLastStop() async throws {
        let (train, state) = try await followed(Fixtures.lateTrain)
        let moment = train.moment(state, now: Fixtures.now)
        #expect(train.title == "Train 1251")
        #expect(moment.label == "Gets to Aurora")
        #expect(moment.status == .late(minutes: 22))
        #expect(moment.nextStop?.hasPrefix("Next stop ") == true)
        #expect(moment.ride.arrives.replacedTime != nil)
    }

    @Test func aRiderWaitingUpTheLineIsToldWhenItGetsToThem() async throws {
        let (train, state) = try await followed(Fixtures.lateTrain, from: "NAPERVILLE", to: "AURORA")
        #expect(train.moment(state, now: Fixtures.now).label == "Gets to Naperville")
    }

    @Test func canceledAndSkippedComeFirst() async throws {
        let canceled = try await followed(Fixtures.canceledTrain, from: "CUS", to: "NAPERVILLE")
        let moment = canceled.train.moment(canceled.state, now: Fixtures.now)
        #expect(moment.headline == .words("Canceled"))
        #expect(moment.label == "Train 1267 isn’t running")
        #expect(moment.ride.progress == nil && canceled.state.isDone)
        #expect(canceled.train.staleDate(canceled.state, now: Fixtures.now) == nil)
        let skipping = try await followed(Fixtures.lateTrain, from: "NAPERVILLE", to: "ROUTE59")
        let skipped = skipping.train.moment(skipping.state, now: Fixtures.now)
        #expect(skipped.headline == .words("Not stopping"))
        #expect(skipped.label == "at Route 59")
    }

    @Test func anLTrainIsLiveAndNeverLate() async throws {
        let (train, state) = try await followed(Fixtures.blueLineTrains[0])
        let moment = train.moment(state, now: Fixtures.now)
        #expect(train.title == "Blue Line")
        #expect(moment.status == .live)
        #expect(moment.ride.arrives.replacedTime == nil)
    }

    /// ActivityKit allows 4 KB for both together
    @Test func fitsInALiveActivity() async throws {
        for id in [Fixtures.lateTrain, Fixtures.brownLineTrain] {
            let (train, state) = try await followed(id)
            let size = try JSONEncoder().encode(train).count + JSONEncoder().encode(state).count
            #expect(size < 2000)
            #expect(try JSONDecoder().decode(FollowedTrain.State.self, from: JSONEncoder().encode(state)) == state)
        }
    }

    @Test(arguments: [RailLink.station("NAPERVILLE"), .trip(from: "CUS", to: "40380"), .train(Fixtures.lateTrain)])
    func aTapOnAWidgetOpensTheApp(link: RailLink) {
        #expect(link.appURL.scheme == "chicagorail")
        #expect(RailLink(link.appURL) == link)
    }
}
