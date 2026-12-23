import ChicagoRailFixtures
@testable import ChicagoRailKit
import Foundation
import Testing

@Suite struct TrainRunTests {
    /// A run calling at A, B, C and D ten minutes apart from 5:00, timed as given
    private func run(
        on line: String = "BNSF", _ realtimes: [String], state: String = "running", next: Int? = 2,
        source: String? = "reported", status: String = "in_transit_to"
    ) async throws -> TrainRun {
        let calls = zip(["A", "B", "C", "D"], realtimes).enumerated().map { index, stop in
            let time = #"{"scheduled":"2026-11-27T17:\#(index)0:00-06:00","realtime":\#(stop.1)}"#
            return #"{"stop":{"stop_id":"\#(stop.0)","name":"\#(stop.0)"},"stop_sequence":\#(index + 1),"arrival":\#(time),"departure":\#(time),"time":\#(time),"pickup":"regular","drop_off":"regular"}"#
        }
        let index = next.map(String.init) ?? "null"
        let vehicle = #"{"lat":41,"lon":-88,"bearing":null,"current_stop_sequence":null,"current_status":"\#(status)","measured_at":"2026-11-27T17:00:00-06:00"}"#
        let body = #"{"trip":\#(train("1", to: "D", on: line)),"route":\#(route(line)),"service_date":"2026-11-27","canceled":false,"alerts":[],"line_alerts":[],"calls":[\#(calls.joined(separator: ","))],"vehicle":\#(vehicle),"stop_index":\#(index),"progress":{"state":"\#(state)","stop_index":\#(index),"source":\#(source.map { "\"\($0)\"" } ?? "null")},\#(answerJSON)}"#
        return try await RailAPI(transport: StubTransport(body)).train(tripID: "1")
    }

    private let onTime = [realtime(), realtime(), realtime(), realtime()]
    private func late(_ iso: String) -> String { realtime("late", delay: 300, predicted: iso) }

    @Test func movesBetweenStopsWithTheClock() async throws {
        let run = try await run(onTime)
        let position = try #require(run.position(now: at("2026-11-27T17:15:00-06:00")))
        #expect(position == TrainPosition(previousIndex: 1, nextIndex: 2, fraction: 0.5))
        #expect(position.stopOffset == 1.5)
        #expect(run.phase(of: 1) == .passed)
        #expect(run.phase(of: 2) == .next)
        #expect(run.phase(of: 3) == .ahead)
    }

    /// Stops behind it have no prediction, so lateness has to come from the one ahead
    @Test func aLateTrainIsAsFarBackAsItIsLate() async throws {
        let run = try await run([realtime(), realtime(), late("2026-11-27T17:25:00-06:00"), late("2026-11-27T17:35:00-06:00")])
        #expect(run.position(now: at("2026-11-27T17:15:00-06:00"))?.fraction == 0)
        #expect(run.position(now: at("2026-11-27T17:20:00-06:00"))?.fraction == 0.5)
        #expect(run.status == .late(minutes: 5))
    }

    @Test func waitsAtTheNextStopUntilToldItHasGoneOn() async throws {
        #expect(try await run(onTime).position(now: at("2026-11-27T17:29:00-06:00"))?.stopOffset == 2)
        #expect(try await run(onTime, status: "stopped_at").position(now: at("2026-11-27T17:12:00-06:00"))?.fraction == 1)
        #expect(try await run(onTime, next: 0).position(now: at("2026-11-27T17:01:00-06:00"))?.stopOffset == 0)
    }

    @Test func passesOverAStopItSkips() async throws {
        let run = try await run([realtime(), realtime("skipped"), late("2026-11-27T17:20:00-06:00"), realtime()])
        let position = try #require(run.position(now: at("2026-11-27T17:10:00-06:00")))
        #expect(position == TrainPosition(previousIndex: 0, nextIndex: 2, fraction: 0.5))
        #expect(position.stopOffset == 1)
    }

    /// The L keeps to its timetable too loosely to say where a train is by the clock
    @Test func anLTrainNotReportingIsNowhere() async throws {
        let onL = try await run(on: "Red", onTime, source: "schedule")
        #expect(!onL.isRunning)
        #expect(onL.position(now: at("2026-11-27T17:15:00-06:00")) == nil)
        let metra = try await run(onTime, source: "schedule")
        #expect(metra.isRunning && !metra.isTracked)
        #expect(metra.status == .scheduled)
    }

    @Test func onlyARunningTrainHasAPlace() async throws {
        let done = try await run(onTime, state: "finished", next: nil, source: nil)
        #expect(done.position(now: Fixtures.now) == nil)
        #expect(done.phase(of: 3) == .passed)
        let waiting = try await run(onTime, state: "not_started", next: nil, source: nil)
        #expect(waiting.phase(of: 0) == .ahead)
        let unheardOf = try await run(onTime, state: "levitating", next: 1)
        #expect(!unheardOf.isRunning)
    }

    @Test func aRecordedLateTrain() async throws {
        let run = try await api.train(Fixtures.lateTrain)
        #expect(run.title == "Train 1251")
        #expect(run.goingTo == "Aurora")
        #expect(run.status == .late(minutes: 22))
        #expect(run.isTracked)
        #expect(run.stops.first { $0.station.id == "ROUTE59" }?.timing.status == .skipped)
        #expect(run.journey.dueFraction != nil)
        let position = try #require(run.position(now: Fixtures.now))
        #expect((0...1).contains(position.fraction))
        #expect(run.stops[position.nextIndex] == run.nextStop)
    }

    @Test func aRecordedCanceledTrain() async throws {
        let run = try await api.train(Fixtures.canceledTrain)
        #expect(run.isCanceled)
        #expect(run.status.label == "Canceled")
        #expect(run.position(now: Fixtures.now) == nil)
    }

    @Test func aRecordedLTrainNeverSaysLate() async throws {
        let run = try await api.train(Fixtures.brownLineTrain)
        #expect(run.title == "Brown Line")
        #expect(run.goingTo.hasSuffix(" and back"))
        #expect(run.status == .live)
        #expect(run.stops.allSatisfy { [.live, .scheduled].contains($0.timing.status) })
        #expect(run.stops.allSatisfy { $0.timing.replacedTime == nil })
        #expect(run.journey.due == nil)
        #expect(Set(run.stops.map(\.id)).count == run.stops.count)
    }
}

@Suite struct VehicleTests {
    @Test func metraSaysHowTrainsAreRunning() async throws {
        let list = try await api.vehicles(.metra)
        #expect(list.vehicles.count > 40)
        #expect(list.vehicles.first { $0.train.number == "1251" }?.status == .late(minutes: 22))
        #expect(list.vehicles.contains { $0.matches("1251") })
        #expect(list.vehicles.filter { $0.matches("union pacific north") }.allSatisfy { $0.line.id.hasPrefix("UP-N") })
        #expect(try await api.vehicles(onLine: "BNSF").vehicles.allSatisfy { $0.line.id == "BNSF" })
    }

    @Test func theLOnlySaysWhenTheyAreComing() async throws {
        let list = try await api.vehicles(.cta)
        #expect(!list.vehicles.isEmpty)
        #expect(list.vehicles.allSatisfy { $0.line.isL && $0.train.direction == nil })
        #expect(list.vehicles.allSatisfy { [.live, .scheduled].contains($0.status) && $0.journey.due == nil })
    }

    @Test func areListedInOrder() async throws {
        let list = try await api.vehicles(.metra).vehicles
        let arrivals = list.bySoonestArrival().map(\.arrives.expected)
        #expect(arrivals == arrivals.sorted())
        let metraElectric = list.byLineAndNumber().filter { $0.line.id == "ME" }.compactMap(\.train.number).compactMap { Int($0) }
        #expect(metraElectric.count > 2)
        #expect(metraElectric == metraElectric.sorted())
    }
}
