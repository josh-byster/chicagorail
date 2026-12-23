import Foundation

/// What every live answer from the API has: when it was true, and whether realtime fed it.
public protocol LiveAnswer: Sendable {
    /// Metra's or CTA's realtime fed this; otherwise every time in it is the timetable's
    var isLive: Bool { get }
    var generatedAt: Date { get }
    /// How old it can be and still be worth showing while a new one is on its way
    var lasts: TimeInterval { get }
}

extension LiveAnswer {
    /// Times and delays, which say how old they are
    public var lasts: TimeInterval { 60 * 60 }

    /// Two minutes old: refreshes have been failing
    public func isStale(now: Date) -> Bool { now.timeIntervalSince(generatedAt) >= 120 }

    /// "Live" or "Scheduled", and "Live · updated 3m ago" once it's stale
    public func freshness(now: Date) -> String {
        let source = isLive ? "Live" : "Scheduled"
        guard isStale(now: now) else { return source }
        return "\(source) · updated \(Int(now.timeIntervalSince(generatedAt)) / 60)m ago"
    }
}

/// Trains reporting where they are right now. Empty when realtime is down; see `isLive`.
public struct VehicleList: LiveAnswer, Hashable, Decodable {
    public let vehicles: [Vehicle]
    /// Then they're somewhere else
    public var lasts: TimeInterval { 2 * 60 }
    public let isLive: Bool
    public let generatedAt: Date

    public init(from decoder: any Decoder) throws {
        vehicles = try decoder.container(keyedBy: CodingKeys.self).decode([Vehicle].self, forKey: .vehicles)
        (isLive, generatedAt) = try WireAnswer(from: decoder).values
    }

    enum CodingKeys: String, CodingKey, CaseIterable { case vehicles }
}

/// What a railroad says about its service now, trains first. Empty when unavailable; see `isLive`.
public struct AlertList: LiveAnswer, Hashable, Decodable {
    public let alerts: [ServiceAlert]
    public let isLive: Bool
    public let generatedAt: Date

    /// How many are about particular trains: worth saying before the list is opened
    public var trainChanges: Int { alerts.filter(\.isAboutTrain).count }

    public init(from decoder: any Decoder) throws {
        alerts = try decoder.container(keyedBy: CodingKeys.self).decode([ServiceAlert].self, forKey: .alerts)
        (isLive, generatedAt) = try WireAnswer(from: decoder).values
    }

    enum CodingKeys: String, CodingKey, CaseIterable { case alerts }
}

/// The part every live answer has in common
struct WireAnswer: Decodable {
    let realtime: Status
    let generatedAt: Date

    struct Status: Decodable {
        let available: Bool

        enum CodingKeys: String, CodingKey, CaseIterable { case available }
    }

    var values: (Bool, Date) { (realtime.available, generatedAt) }

    enum CodingKeys: String, CodingKey, CaseIterable {
        case realtime
        case generatedAt = "generated_at"
    }
}
