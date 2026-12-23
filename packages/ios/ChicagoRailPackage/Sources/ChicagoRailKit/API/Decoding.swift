import Foundation

/// An enum the API may add to: a value this version doesn't know becomes `unrecognized` instead of failing the answer
protocol LenientEnum: RawRepresentable, Hashable, Decodable, CaseIterable, Sendable where RawValue == String {
    static var unrecognized: Self { get }
}

extension LenientEnum {
    init(from decoder: any Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unrecognized
    }
}

extension JSONDecoder {
    /// Reads the API's date-times: ISO 8601 with an offset
    static var rail: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let text = try container.decode(String.self)
            guard let date = date(iso: text) else {
                throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not a date-time: \(text)")
            }
            return date
        }
        return decoder
    }

    private static func date(iso text: String) -> Date? {
        (try? Date.ISO8601FormatStyle().parse(text))
            ?? (try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(text))
    }
}

/// The API's own answers about stations and lines, as of this version of the app
package enum BundledData {
    package static func stations(_ agency: Agency) -> Data { load("stops-\(agency.rawValue)") }
    package static func lines(_ agency: Agency) -> Data { load("routes-\(agency.rawValue)") }

    private static func load(_ name: String) -> Data {
        Bundle.module.url(forResource: name, withExtension: "json").flatMap { try? Data(contentsOf: $0) } ?? Data()
    }
}
