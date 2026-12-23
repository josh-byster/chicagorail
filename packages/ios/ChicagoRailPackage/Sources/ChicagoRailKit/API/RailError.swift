import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Why there's no answer, in words a rider can use: show `message`.
public enum RailError: Error, Hashable, Sendable {
    /// The phone has no connection
    case offline
    /// It has one, but Chicago Rail didn't answer
    case unreachable
    case notFound(Missing)
    /// Chicago Rail answered that something is wrong on its side
    case server
    /// A question or an answer that makes no sense: a bug, or an app too old for the API
    case unexpected

    public enum Missing: Hashable, Sendable {
        case station, line, train
        /// The train exists, but not on that day
        case trainThatDay
    }

    public var message: String {
        switch self {
        case .offline: "You’re offline. Check your connection and try again."
        case .unreachable: "Can’t reach Chicago Rail right now. Try again in a moment."
        case .notFound(.station): "That station isn’t in the current schedule."
        case .notFound(.line): "That line isn’t in the current schedule."
        case .notFound(.train): "That train isn’t in the current schedule."
        case .notFound(.trainThatDay): "That train doesn’t run that day."
        case .server: "Chicago Rail is having trouble. Try again in a moment."
        case .unexpected: "Something went wrong loading this. Try again in a moment."
        }
    }

    /// Whether asking again could help, so a button for it makes sense
    public var canRetry: Bool {
        if case .notFound = self { false } else { true }
    }

    /// Something thrown while waiting for an answer
    init(transport error: any Error) {
        self = switch (error as? URLError)?.code {
        case .notConnectedToInternet, .networkConnectionLost, .dataNotAllowed, .internationalRoamingOff: .offline
        default: .unreachable
        }
    }

    /// An answer that isn't a success, with the API's RFC 9457 problem
    init(status: Int, body: Data) {
        struct Problem: Decodable { let type: String? }
        let type = (try? JSONDecoder().decode(Problem.self, from: body))?.type?.split(separator: "/").last
        self = switch type {
        case "stop-not-found": .notFound(.station)
        case "route-not-found": .notFound(.line)
        case "trip-not-found": .notFound(.train)
        case "trip-not-running": .notFound(.trainThatDay)
        default: status == 429 || status >= 500 ? .server : .unexpected
        }
    }
}

extension RailError: LocalizedError {
    public var errorDescription: String? { message }
}
