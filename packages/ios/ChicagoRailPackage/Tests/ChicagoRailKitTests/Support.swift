import ChicagoRailFixtures
import ChicagoRailKit
import Foundation

let api = RailAPI(transport: FixtureTransport(), clock: Fixtures.clock)

/// "2026-11-27T17:00:00-06:00"
func at(_ iso: String) -> Date { try! Date(iso, strategy: .iso8601) }

extension Date {
    func adding(minutes: Double) -> Date { addingTimeInterval(minutes * 60) }
}

/// Answers every request the same way, and remembers what was asked
final class StubTransport: Transport, @unchecked Sendable {
    private let lock = NSLock()
    private var asked: [String] = []
    private let answer: @Sendable (URL) async throws -> TransportResponse

    init(_ answer: @escaping @Sendable (URL) async throws -> TransportResponse) {
        self.answer = answer
    }

    convenience init(status: Int = 200, _ body: String) {
        self.init { _ in TransportResponse(status: status, body: Data(body.utf8)) }
    }

    /// "/v1/stops/CUS?…"
    var requests: [String] { lock.withLock { asked } }

    func get(_ url: URL) async throws -> TransportResponse {
        lock.withLock { asked.append(url.absoluteString.replacingOccurrences(of: "https://api.chicagorail.app", with: "")) }
        return try await answer(url)
    }
}

final class MemoryCache: AnswerCache, @unchecked Sendable {
    private let lock = NSLock()
    private var values: [String: Data] = [:]

    var count: Int { lock.withLock { values.count } }
    func data(forKey key: String) -> Data? { lock.withLock { values[key] } }
    func set(_ data: Data, forKey key: String) { lock.withLock { values[key] = data } }
}

// MARK: JSON as the API writes it

func realtime(_ state: String = "scheduled", delay: Int? = nil, predicted: String? = nil) -> String {
    #"{"state":"\#(state)","delay_seconds":\#(delay.map(String.init) ?? "null"),"predicted":\#(predicted.map { "\"\($0)\"" } ?? "null")}"#
}

func call(_ scheduled: String, _ realtime: String = realtime(), sequence: Int = 1) -> String {
    #"{"stop_sequence":\#(sequence),"scheduled":"\#(scheduled)","realtime":\#(realtime)}"#
}

func route(_ id: String) -> String {
    #"{"route_id":"\#(id)","name":"\#(id) Line","short_name":null,"long_name":null,"color":"C60C30","text_color":null}"#
}

func train(_ id: String, to headsign: String, on line: String, direction: String? = nil, way: Int = 0) -> String {
    #"{"trip_id":"\#(id)","route_id":"\#(line)","headsign":"\#(headsign)","short_name":null,"direction_id":\#(way),"direction":\#(direction.map { "\"\($0)\"" } ?? "null"),"origin":{"stop_id":"A","name":"A"},"destination":{"stop_id":"Z","name":"Z"}}"#
}

func event(
    _ id: String, on line: String = "Red", to headsign: String = "Howard", _ scheduled: String,
    _ realtime: String = realtime(), day: String = "2026-11-27", way: Int = 0
) -> String {
    #"{"trip":\#(train(id, to: headsign, on: line, way: way)),"route":\#(route(line)),"service_date":"\#(day)","alerts":[],"stop_sequence":1,"scheduled":"\#(scheduled)","realtime":\#(realtime),"pickup":"regular","drop_off":"regular"}"#
}

let stationJSON = #"{"stop_id":"41320","name":"Belmont","also_known_as":[],"description":null,"lat":41.9,"lon":-87.6,"zone_id":null,"url":null,"wheelchair_boarding":"accessible","route_ids":["Red"]}"#
let answerJSON = #""realtime":{"configured":true,"available":true,"fetched_at":null},"generated_at":"2026-11-27T17:00:00-06:00""#

func board(_ events: String...) async throws -> Board {
    let body = #"{"stop":\#(stationJSON),"events":[\#(events.joined(separator: ","))],"window":{},"alerts":[],\#(answerJSON)}"#
    return try await RailAPI(transport: StubTransport(body)).board(at: "41320")
}
