@testable import ChicagoRailKit
import Foundation
import Testing

/// The API's contract is `packages/frontend/openapi.json`. The Kit's types are written by hand (no Swift generator is
/// in the toolchain), so this is what notices when the two part ways.
@Suite(.enabled(if: Contract.file != nil, "Only in the repository"))
struct ContractTests {
    private let schemas: [String: [String: Any]]

    init() throws {
        let document = try JSONSerialization.jsonObject(with: Data(contentsOf: #require(Contract.file))) as? [String: Any]
        let components = document?["components"] as? [String: Any]
        schemas = try #require(components?["schemas"] as? [String: [String: Any]])
    }

    @Test(arguments: read)
    func theAPIHasWhatIsRead(schema: String, keys: [String]) throws {
        let required = try Set(#require(schemas[schema]?["required"] as? [String], "\(schema) is gone from the API"))
        #expect(Set(keys).subtracting(required).isEmpty)
    }

    @Test func everyStateIsKnown() throws {
        func states(_ schema: String, _ property: String) throws -> Set<String> {
            let properties = try #require(schemas[schema]?["properties"] as? [String: [String: Any]])
            return try Set(#require(properties[property]?["enum"] as? [String]))
        }
        #expect(try states("Realtime", "state") == Set(WireRealtime.State.allCases.map(\.rawValue)))
        #expect(try states("Progress", "state") == Set(WireProgress.State.allCases.map(\.rawValue)))
        #expect(schemas["Agency"]?["enum"] as? [String] == Agency.allCases.map(\.rawValue))
    }
}

/// Each schema in the contract, and what the Kit reads from it
private let read: [(schema: String, keys: [String])] = [
    ("Route", keys(Line.CodingKeys.self)),
    ("RouteRef", keys(Line.CodingKeys.self)),
    ("RouteResponse", keys(LineStops.CodingKeys.self)),
    ("Pattern", keys(LineStops.Pattern.CodingKeys.self)),
    ("StopListItem", keys(Station.CodingKeys.self)),
    ("StopRef", keys(StationRef.CodingKeys.self)),
    ("TripRef", keys(Train.CodingKeys.self)),
    ("Realtime", keys(WireRealtime.CodingKeys.self)),
    ("TimedCall", keys(WireCall.CodingKeys.self) + keys(Trip.CallKeys.self)),
    ("RealtimeStatus", keys(WireAnswer.Status.CodingKeys.self)),
    ("StopEventsResponse", keys(Board.CodingKeys.self) + keys(WireAnswer.CodingKeys.self)),
    ("StopEvent", keys(Departure.CodingKeys.self) + keys(WireCall.CodingKeys.self)),
    ("DirectTripsResponse", keys(TripSearch.CodingKeys.self) + keys(WireAnswer.CodingKeys.self)),
    ("DirectTrip", keys(Trip.CodingKeys.self)),
    ("TripInstanceResponse", keys(TrainRun.CodingKeys.self) + keys(WireAnswer.CodingKeys.self)),
    ("TripCall", keys(TrainStop.Wire.CodingKeys.self)),
    ("Progress", keys(WireProgress.CodingKeys.self)),
    ("VehiclesResponse", keys(VehicleList.CodingKeys.self) + keys(WireAnswer.CodingKeys.self)),
    ("VehicleInService", keys(Vehicle.CodingKeys.self)),
    ("VehiclePosition", keys(WirePosition.CodingKeys.self)),
    ("AlertsResponse", keys(AlertList.CodingKeys.self) + keys(WireAnswer.CodingKeys.self)),
    ("ServiceAlert", keys(ServiceAlert.CodingKeys.self)),
]

private func keys<Keys: CodingKey & CaseIterable>(_ type: Keys.Type) -> [String] {
    type.allCases.map(\.stringValue)
}

private enum Contract {
    static let file: URL? = {
        let packages = URL(filePath: #filePath).pathComponents.dropLast(5)
        let file = URL(filePath: packages.joined(separator: "/")).appending(path: "frontend/openapi.json")
        return FileManager.default.fileExists(atPath: file.path) ? file : nil
    }()
}
