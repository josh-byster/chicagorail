import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// How the API is reached: the network, or recorded answers in tests and previews.
public protocol Transport: Sendable {
    /// Throws only when there's no answer at all; an error the API reports is an answer, with its status
    func get(_ url: URL) async throws -> TransportResponse
}

public struct TransportResponse: Sendable {
    public let status: Int
    public let body: Data

    public init(status: Int, body: Data) {
        self.status = status
        self.body = body
    }
}

public struct URLSessionTransport: Transport {
    private let session: URLSession

    public init() {
        let configuration = URLSessionConfiguration.default
        // Someone on a platform would rather be told than wait a minute
        configuration.timeoutIntervalForRequest = 15
        configuration.httpAdditionalHeaders = ["Accept": "application/json"]
        session = URLSession(configuration: configuration)
    }

    public func get(_ url: URL) async throws -> TransportResponse {
        let (body, response) = try await session.data(from: url)
        return TransportResponse(status: (response as? HTTPURLResponse)?.statusCode ?? 0, body: body)
    }
}
