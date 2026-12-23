import Foundation

/// Somewhere in the app, as the website's own links: for sharing, for a widget to open, and for opening either.
///
///     RailLink.station("NAPERVILLE", day: nil).url   // https://chicagorail.app/?from=NAPERVILLE
///     RailLink(url)                                   // in .onOpenURL, for `url` and `appURL` alike
public enum RailLink: Hashable, Sendable {
    /// A day only when it isn't today
    case station(String, day: ServiceDay? = nil)
    case trip(from: String, to: String, day: ServiceDay? = nil)
    /// Without a day, its current run
    case train(tripID: String, day: ServiceDay?)

    public static func train(_ run: RunID) -> RailLink { .train(tripID: run.tripID, day: run.day) }

    public var url: URL {
        var parts = URLComponents(string: "https://chicagorail.app/")!
        let query: [(String, String?)] = switch self {
        case .station(let id, let day): [("from", id), ("date", day?.rawValue)]
        case .trip(let from, let to, let day): [("from", from), ("to", to), ("date", day?.rawValue)]
        case .train(let id, let day): [("train", id), ("service_date", day?.rawValue)]
        }
        parts.queryItems = query.compactMap { name, value in value.map { URLQueryItem(name: name, value: $0) } }
        return parts.url!
    }

    /// The same, as `chicagorail://open?from=NAPERVILLE`: a scheme only this app receives, so a tap on a widget or
    /// Live Activity never ends up in the browser
    public var appURL: URL {
        var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)!
        parts.scheme = "chicagorail"
        parts.host = "open"
        parts.path = ""
        return parts.url!
    }

    /// Nil when the link doesn't ask about anything, like the start page
    public init?(_ url: URL) {
        let items = URLComponents(url: url, resolvingAgainstBaseURL: true)?.queryItems ?? []
        func value(_ name: String) -> String? {
            items.first { $0.name == name }?.value.flatMap { $0.isEmpty ? nil : $0 }
        }
        let day = value("date").flatMap(ServiceDay.init(rawValue:))
        if let train = value("train") {
            self = .train(tripID: train, day: value("service_date").flatMap(ServiceDay.init(rawValue:)))
        } else if let from = value("from"), let to = value("to") {
            self = .trip(from: from, to: to, day: day)
        } else if let from = value("from") {
            self = .station(from, day: day)
        } else {
            return nil
        }
    }
}
