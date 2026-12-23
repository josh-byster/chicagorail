import Foundation

public enum Agency: String, CaseIterable, Codable, Sendable {
    case metra
    case cta

    /// "Metra" or "L"
    public var name: String { self == .metra ? "Metra" : "L" }
}

/// A Metra or L line.
public struct Line: Hashable, Identifiable, Sendable {
    /// `BNSF`, `UP-NW`, `Red`, `Brn`
    public let id: String
    /// "Union Pacific Northwest", "Red Line"
    public let name: String
    /// For a badge: "UP-NW", "Red"
    public let badge: String
    public let color: LineColor

    public init(id: String, name: String, badge: String, color: LineColor) {
        self.id = id
        self.name = name
        self.badge = badge
        self.color = color
    }

    public var agency: Agency { isL ? .cta : .metra }
    public var isL: Bool { Self.lNames[id] != nil }

    /// "Red" for `Red`, "Brown" for `Brn`; Metra's ids are what its lines are called
    public static func badge(forID id: String) -> String { lNames[id] ?? id }

    static let lNames = [
        "Red": "Red", "P": "Purple", "Y": "Yellow", "Blue": "Blue",
        "Pink": "Pink", "G": "Green", "Org": "Orange", "Brn": "Brown",
    ]

    /// Every line as of this version of the app, for before the API answers or without it
    public static let bundled: [Line] = Agency.allCases.flatMap {
        (try? JSONDecoder.rail.decode(WireLines.self, from: BundledData.lines($0)))?.routes ?? []
    }

    /// A line of a station or saved station, by its id
    public static func bundled(_ id: String) -> Line? { bundled.first { $0.id == id } }
}

struct WireLines: Decodable {
    let routes: [Line]
}

extension Line: Decodable {
    enum CodingKeys: String, CodingKey, CaseIterable {
        case id = "route_id"
        case name
        case shortName = "short_name"
        case color
    }

    public init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        id = try values.decode(String.self, forKey: .id)
        name = try values.decode(String.self, forKey: .name)
        let short = try values.decodeIfPresent(String.self, forKey: .shortName)
        badge = short ?? (name.hasSuffix(" Line") ? String(name.dropLast(5)) : name)
        color = LineColor(hex: try values.decodeIfPresent(String.self, forKey: .color) ?? "") ?? .unknown
    }
}

/// A line's color, and what can be read on it.
public struct LineColor: Hashable, Sendable {
    /// 0 to 1, sRGB
    public let red, green, blue: Double

    /// "29C233" or "#29C233"
    public init?(hex: String) {
        let digits = hex.hasPrefix("#") ? hex.dropFirst() : Substring(hex)
        guard digits.count == 6, digits.allSatisfy(\.isHexDigit), let value = UInt32(digits, radix: 16) else { return nil }
        red = Double(value >> 16 & 0xFF) / 255
        green = Double(value >> 8 & 0xFF) / 255
        blue = Double(value & 0xFF) / 255
    }

    private init(red: Double, green: Double, blue: Double) {
        self.red = red
        self.green = green
        self.blue = blue
    }

    /// Grey, for a line the feed gives no color
    public static let unknown = LineColor(hex: "6B7280")!

    /// "29C233", to keep in a Live Activity's attributes
    public var hex: String {
        [red, green, blue].map { channel in
            let text = String(Int((channel * 255).rounded()), radix: 16, uppercase: true)
            return text.count == 1 ? "0" + text : text
        }.joined()
    }

    /// Black or white, whichever contrasts more. Metra's own text colors aren't always readable.
    public var ink: Ink {
        func linear(_ channel: Double) -> Double {
            channel <= 0.04045 ? channel / 12.92 : pow((channel + 0.055) / 1.055, 2.4)
        }
        let luminance = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
        // Above this, WCAG contrast is higher against black
        return luminance > 0.179 ? .black : .white
    }

    /// In the dark, where full-strength colors look lit up and maroon, brown, purple and navy hardly show: mixed with
    /// a light grey, the dark ones by enough to be seen
    public var softened: LineColor {
        let brightness = 0.299 * red + 0.587 * green + 0.114 * blue
        let share = brightness < 0.15 ? 0.36 : brightness < 0.27 ? 0.22 : 0.14
        func soft(_ channel: Double) -> Double { channel + (0.804 - channel) * share }
        return LineColor(red: soft(red), green: soft(green), blue: soft(blue))
    }

    public enum Ink: Sendable { case black, white }
}

/// The stops a line's trains make, for drawing it.
public struct LineStops: Hashable, Sendable, Decodable {
    public let line: Line
    /// Most common first within each direction
    public let patterns: [Pattern]

    public struct Pattern: Hashable, Sendable, Decodable {
        public let headsign: String?
        /// How many trips in the schedule run it
        public let tripCount: Int
        public let stops: [StationRef]

        enum CodingKeys: String, CodingKey, CaseIterable {
            case headsign
            case tripCount = "trip_count"
            case stops
        }
    }

    enum CodingKeys: String, CodingKey, CaseIterable {
        case line = "route"
        case patterns
    }
}
