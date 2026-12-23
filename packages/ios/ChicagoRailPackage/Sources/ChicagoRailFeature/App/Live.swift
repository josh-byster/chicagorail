import ChicagoRailKit
import Observation
import SwiftUI

/// An answer that's asked for again and again while it's on screen. A refresh that fails keeps the last one,
/// which says itself how old it is; only having none is an error to show.
@MainActor
@Observable
final class Live<Answer: Sendable> {
    private(set) var answer: Answer?
    private(set) var error: RailError?
    /// Goes up when the rider asks to try again
    private(set) var attempt = 0

    @ObservationIgnored private var key: String?
    @ObservationIgnored private var request: (@MainActor () async throws -> Answer)?

    /// Asks until its task is cancelled. A different `key` is a different question, so the old answer goes.
    func keep(_ key: String, every interval: Duration, _ request: @escaping @MainActor () async throws -> Answer) async {
        if self.key != key {
            self.key = key
            answer = nil
            error = nil
        }
        self.request = request
        while !Task.isCancelled {
            await refresh()
            // Suspending the app doesn't stop this clock, so it asks again as soon as it's back
            try? await Task.sleep(for: interval, clock: .continuous)
        }
    }

    func refresh() async {
        guard let request else { return }
        do {
            answer = try await request()
            error = nil
        } catch let error as RailError {
            self.error = error
        } catch {
            // Cancelled: nothing to show
        }
    }

    func retry() {
        error = nil
        attempt += 1
    }
}

extension View {
    /// Keeps `live` answered while this view is on screen
    func keeping<Answer>(
        _ live: Live<Answer>, _ key: String, every interval: Duration = RailAPI.Refresh.times,
        _ request: @escaping @MainActor () async throws -> Answer
    ) -> some View {
        task(id: "\(key) \(live.attempt)") { await live.keep(key, every: interval, request) }
    }
}
