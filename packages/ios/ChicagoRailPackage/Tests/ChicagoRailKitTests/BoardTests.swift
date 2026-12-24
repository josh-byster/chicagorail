import ChicagoRailFixtures
@testable import ChicagoRailKit
import Foundation
import Testing

private let now = at("2026-11-27T17:00:00-06:00")
private func minutes(_ minutes: Double) -> String { now.adding(minutes: minutes).formatted(.iso8601) }

@Suite struct TimingTests {
    private func timing(_ line: String, _ realtime: String) async throws -> Timing {
        try #require(try await board(event("1", on: line, "2026-11-27T17:10:00-06:00", realtime)).departures.first).timing
    }

    /// The minutes are the ones between the two times shown, which leave out the seconds
    @Test(arguments: [
        ("on_time", 40, "On time"), ("late", 61, "1 min late"), ("late", 90, "1 min late"), ("late", 1320, "22 min late"),
        ("early", -130, "3 min early"), ("early", -120, "2 min early"),
    ])
    func metraSaysHowATrainIsRunning(state: String, delay: Int, label: String) async throws {
        let predicted = at("2026-11-27T17:10:00-06:00").addingTimeInterval(Double(delay))
        let timing = try await timing("BNSF", realtime(state, delay: delay, predicted: predicted.formatted(.iso8601)))
        #expect(timing.status.label == label)
        #expect(timing.expected == predicted)
        #expect((timing.replacedTime != nil) == (abs(delay) >= 60))
    }

    /// Which trip an L train is making is a guess, so how late it is isn't known
    @Test(arguments: ["on_time", "late", "early"])
    func theLIsLiveButNeverLate(state: String) async throws {
        let timing = try await timing("Red", realtime(state, delay: 240, predicted: "2026-11-27T17:14:00-06:00"))
        #expect(timing.status == .live)
        #expect(timing.expected == at("2026-11-27T17:14:00-06:00"))
        #expect(timing.replacedTime == nil)
        #expect(timing.status.isNews == false)
    }

    @Test(arguments: ["Red", "BNSF"])
    func withNoLiveWordItIsScheduled(line: String) async throws {
        let timing = try await timing(line, realtime())
        #expect(timing.status.label == "Scheduled")
        #expect(timing.status.tone == .neutral)
        #expect(timing.expected == at("2026-11-27T17:10:00-06:00"))
    }

    @Test func canceledAndSkippedKeepTheirTimetableTime() async throws {
        #expect(try await timing("BNSF", realtime("canceled")).status == .canceled)
        let skipped = try await timing("BNSF", realtime("skipped"))
        #expect(skipped.isOff)
        #expect(skipped.status.label == "Not stopping")
        #expect(skipped.expected == at("2026-11-27T17:10:00-06:00"))
    }

    @Test func aStateThisVersionDoesntKnowIsScheduled() async throws {
        #expect(try await timing("BNSF", realtime("teleported", delay: 5)).status == .scheduled)
    }

    @Test func survivesALiveActivity() throws {
        let timing = Timing(scheduled: now, expected: now.adding(minutes: 4), status: .late(minutes: 4))
        #expect(try JSONDecoder().decode(Timing.self, from: JSONEncoder().encode(timing)) == timing)
    }
}

@Suite struct CountdownTests {
    private func read(_ board: Board) -> [[String?]] {
        board.countdowns(now: now).map { [$0.destination, $0.wait, $0.thenText] }
    }

    @Test func groupsTrainsByWhereTheyGo() async throws {
        let board = try await board(
            event("1", to: "Howard", minutes(0.5)), event("2", to: "95th", minutes(4)), event("3", to: "Howard", minutes(9)),
            event("4", to: "Howard", minutes(17)), event("5", to: "Howard", minutes(25))
        )
        #expect(read(board) == [["95th", "4 min", nil], ["Howard", "Due", "then 9, 17 min"]])
    }

    @Test func dropsTrainsThatHaveGoneAndGivesTheTimeOfOneHoursAway() async throws {
        #expect(read(try await board(event("1", minutes(-1)), event("2", minutes(300)))) == [["Howard", "10:00 PM", nil]])
    }

    /// The few that turn short, hours before they run: "Racine 10:00 PM" beside "Forest Park 3 min"
    @Test func leavesOutAPlaceHoursOffWhenAnotherTheSameWayIsSoon() async throws {
        let board = try await board(
            event("1", on: "Blue", to: "Forest Park", minutes(3)), event("2", on: "Blue", to: "O'Hare", minutes(59), way: 1),
            event("3", on: "Blue", to: "Racine", minutes(60)), event("4", on: "Blue", to: "Jefferson Park", minutes(300), way: 1)
        )
        #expect(read(board) == [["Forest Park", "3 min", nil], ["O'Hare", "59 min", nil]])
    }

    @Test func keepsAPlaceHoursOffWhenNothingElseGoesThatWay() async throws {
        let board = try await board(
            event("1", on: "Brn", to: "Kimball", minutes(3)), event("2", on: "Brn", to: "Loop", minutes(300)),
            event("3", on: "P", to: "Howard", minutes(300), way: 1), event("4", on: "Red", to: "95th", minutes(4), way: 1)
        )
        #expect(read(board).map { $0[0] } == ["Kimball", "Loop", "Howard", "95th"])
    }

    @Test func keepsLinesToTheSamePlaceApart() async throws {
        let board = try await board(event("1", on: "P", to: "Loop", minutes(2)), event("2", on: "Brn", to: "Loop", minutes(3)))
        #expect(board.countdowns(now: now).map(\.line.id) == ["Brn", "P"])
        #expect(board.countdowns(now: now, lineID: "P").map(\.wait) == ["2 min"])
    }

    @Test func aRecordedBoardMixesLiveAndScheduled() async throws {
        let board = try await api.board(at: Fixtures.clarkLake)
        let rows = board.countdowns(now: Fixtures.now)
        #expect(rows.first?.id == Countdown.ID(lineID: "Blue", destination: "Forest Park"))
        #expect(rows.first?.isLive == true)
        #expect(rows.first?.next.run == Fixtures.blueLineTrains[0])
        #expect(rows.contains { !$0.isLive })
        #expect(board.departures.allSatisfy { [.live, .scheduled].contains($0.timing.status) })
        #expect(Set(board.departures.map(\.id)).count == board.departures.count)
    }

    @Test func withoutLiveDataItIsAllScheduled() async throws {
        let board = try await api.board(at: Fixtures.howard)
        #expect(board.freshness(now: Fixtures.now) == "Scheduled")
        #expect(!board.countdowns(now: Fixtures.now).isEmpty)
        #expect(board.countdowns(now: Fixtures.now).allSatisfy { !$0.isLive })
    }
}

@Suite struct BoardTests {
    /// Under where it goes: what the figure beside it doesn't say
    @Test func aRowSaysEachThingOnce() async throws {
        let departures = try await board(
            event("1", on: "BNSF", minutes(4)), event("2", on: "BNSF", minutes(69)), event("3", on: "BNSF", minutes(5), realtime("canceled"))
        ).departures
        func details(_ id: String, namesLine: Bool = false) -> String? {
            departures.first { $0.train.tripID == id }?.details(now: now, namesLine: namesLine)
        }
        #expect(details("1") == "5:04 PM" && details("1", namesLine: true) == "BNSF · 5:04 PM")
        #expect(details("2") == "in 1 hr 9 min")
        #expect(details("3") == "" && details("3", namesLine: true) == "BNSF")
    }

    @Test func aRecordedBoardShowsEveryState() async throws {
        let board = try await api.board(at: Fixtures.naperville)
        func status(_ number: String) -> String? { board.departures.first { $0.train.number == number }?.timing.status.label }
        #expect(board.station.title == "Naperville Station")
        #expect(board.lines.map(\.badge) == ["BNSF"])
        #expect(board.freshness(now: Fixtures.now) == "Live")
        #expect(status("1251") == "22 min late")
        #expect(status("1284") == "3 min early")
        #expect(status("1267") == "Canceled")
        #expect(status("1261") == "On time")
        #expect(status("1281") == "Scheduled")
        #expect(board.departures.first { $0.train.number == "1275" }?.alerts.count == 1)
    }

    @Test func splitsByDirection() async throws {
        let board = try await api.board(at: Fixtures.naperville)
        #expect(board.goesBothWays(now: Fixtures.now))
        let inbound = board.upcoming(now: Fixtures.now, direction: .inbound)
        #expect(!inbound.isEmpty)
        #expect(inbound.allSatisfy { $0.train.headsign == "Chicago Union Station" })
        #expect(try await !api.board(at: Fixtures.unionStation).goesBothWays(now: Fixtures.now))
    }

    /// A board can be on screen a while without a new answer
    @Test func trainsDropOffAMinuteAfterTheyGo() async throws {
        let board = try await board(event("1", on: "BNSF", minutes(0)), event("2", on: "BNSF", minutes(5)))
        #expect(board.upcoming(now: now.addingTimeInterval(59)).count == 2)
        #expect(board.upcoming(now: now.addingTimeInterval(60)).count == 1)
        #expect(board.freshness(now: now.addingTimeInterval(185)) == "Live · updated 3m ago")
    }

    /// At 12:05 AM the 11:40 PM train is still last night's
    @Test func afterMidnightATrainKeepsItsOwnDay() async throws {
        let late = event("2107", on: "MD-N", "2026-11-28T00:10:00-06:00", day: "2026-11-27")
        let departure = try #require(try await board(late).departures.first)
        #expect(departure.run == RunID(tripID: "2107", day: try #require(ServiceDay(rawValue: "2026-11-27"))))
        #expect(ChicagoTime.clock(departure.timing.expected) == "12:10 AM")
        #expect(departure.day != ServiceDay(containing: departure.timing.expected))
    }
}

@Suite struct TripTests {
    @Test func theNextTrainIsOneThatRuns() async throws {
        let search = try await api.trips(from: "CUS", to: "NAPERVILLE")
        #expect(search.next(now: Fixtures.now)?.train.number == "1265")
        let canceled = try #require(search.trips.first { $0.train.number == "1267" })
        #expect(canceled.trouble == .canceled)
        #expect(canceled.status == .canceled)
        // Still listed, so nobody waits for it
        let atQuarterPast = at("2026-12-23T17:15:00-06:00")
        #expect(search.upcoming(now: atQuarterPast).first?.train.number == "1267")
        #expect(search.next(now: atQuarterPast)?.train.number == "1269")
    }

    /// To Naperville there's only the BNSF; to Western Ave a train's number alone doesn't say which line it's on
    @Test func trainsOfSeveralLinesSayWhich() async throws {
        let one = try await api.trips(from: "CUS", to: "NAPERVILLE").trips
        #expect(!one.areOfSeveralLines)
        #expect(one[0].title(namesLine: one.areOfSeveralLines) == "Train 1265")
        #expect(one[0].spoken(now: Fixtures.now).hasPrefix("Train 1265, departs"))

        let several = try await api.trips(from: "CUS", to: "WESTERNAVE").trips
        #expect(several.areOfSeveralLines && Set(several.map(\.line.badge)) == ["MD-N", "MD-W", "NCS"])
        for trip in several {
            let number = try #require(trip.train.number)
            #expect(trip.title(namesLine: true) == "\(trip.line.badge) \(number)")
            #expect(trip.spoken(now: Fixtures.now, namesLine: true).hasPrefix("Train \(number), \(trip.line.badge), departs"))
        }
        // One that has left counts too, when the rest are of another line
        let left = try await api.tripsUnderway(from: "CUS", to: "WESTERNAVE").underway(now: Fixtures.now)
        #expect(left.map { $0.spokenUnderway(now: Fixtures.now, namesLine: true) } == ["Train 113, NCS, on its way, arrives 5:16 PM, in 7 minutes"])
        #expect((several.filter { $0.line.id == "MD-N" } + left).areOfSeveralLines)
        // The L's trains go by their line already
        let l = try #require(try await api.trips(from: "40890", to: "40380").trips.first)
        #expect(l.title(namesLine: true) == "Blue Line" && l.spoken(now: nil, namesLine: true).hasPrefix("Blue Line, departs"))
    }

    @Test func trainsOnTheirWayAreLastToLeaveFirst() async throws {
        let underway = try await api.tripsUnderway(from: "CUS", to: "NAPERVILLE").underway(now: Fixtures.now)
        #expect(underway.contains { $0.run == Fixtures.lateTrain })
        #expect(underway.map(\.departure.expected) == underway.map(\.departure.expected).sorted(by: >))
        #expect(underway.allSatisfy { $0.arrival.expected > Fixtures.now })
    }

    @Test func howFarAlongAnUnderwayTrainIs() async throws {
        let trip = try #require(try await api.tripsUnderway(from: "CUS", to: "NAPERVILLE").trips.first { $0.run == Fixtures.lateTrain })
        #expect((0.01..<1).contains(trip.journey.fraction(now: Fixtures.now)))
        #expect(trip.journey.fraction(now: .distantPast) == 0)
        #expect(trip.journey.fraction(now: .distantFuture) == 1)
    }

    @Test func aTrainThatPassesTheRidersStopIsTrouble() async throws {
        func trip(_ departure: String, _ arrival: String) async throws -> Trip {
            let trip = #"{"trip":\#(train("1", to: "Z", on: "BNSF")),"route":\#(route("BNSF")),"service_date":"2026-11-27","alerts":[],"departure":\#(call("2026-11-27T17:30:00-06:00", departure)),"arrival":\#(call("2026-11-27T18:00:00-06:00", arrival, sequence: 5)),"scheduled_duration_seconds":1800,"stops_between":3}"#
            let body = #"{"origin":\#(stationJSON),"destination":\#(stationJSON),"trips":[\#(trip)],"window":{},"alerts":[],\#(answerJSON)}"#
            return try #require(try await RailAPI(transport: StubTransport(body)).trips(from: "A", to: "B").trips.first)
        }
        #expect(try await trip(realtime("skipped"), realtime()).trouble == .skipsOrigin)
        #expect(try await trip(realtime(), realtime("skipped")).trouble == .skipsDestination)
        #expect(try await trip(realtime(), realtime("skipped")).status.label == "Not stopping")
        // Losing time on the way makes the ride longer; with only one end live, the timetable's is all there is
        let late = realtime("late", delay: 600, predicted: "2026-11-27T18:10:00-06:00")
        let onTime = realtime("on_time", delay: 0, predicted: "2026-11-27T17:30:00-06:00")
        #expect(try await trip(onTime, late).rideMinutes == 40)
        #expect(try await trip(realtime(), late).rideMinutes == 30)
    }
}
