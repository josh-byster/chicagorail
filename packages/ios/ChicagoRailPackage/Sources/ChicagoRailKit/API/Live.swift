import Foundation
import Observation

/// An answer that's asked for again and again while it's on screen. What was last heard is shown until there's a new
/// one, and a refresh that fails keeps it: it says itself how old it is. Only having none is an error to show.
@MainActor
@Observable
public final class Live<Answer: Sendable> {
    public private(set) var answer: Answer?
    public private(set) var error: RailError?
    /// Goes up when the rider asks to try again
    public private(set) var attempt = 0
    /// How many times in a row there was no new answer
    public private(set) var failures = 0

    public typealias Question = @MainActor (RailAPI) async throws -> Answer

    @ObservationIgnored private var key: String?
    @ObservationIgnored private var request: (@MainActor () async throws -> Answer)?
    /// How many times it was asked, and which of those has been answered last
    @ObservationIgnored private var asked = 0
    @ObservationIgnored private var answered = 0

    /// How soon to ask again when there was no answer
    static var retry: Duration { .seconds(10) }

    public init() {}

    /// Asks until its task is cancelled. A different `key` is a different question, so the old answer goes.
    public func keep(_ key: String, every interval: Duration, from api: RailAPI, _ question: @escaping Question) async {
        if self.key != key {
            self.key = key
            answer = nil
            error = nil
            failures = 0
        }
        request = { try await question(api) }
        if answer == nil, let remembered = api.remembered, let last = try? await question(remembered),
           answer == nil, self.key == key {
            answer = last
        }
        while !Task.isCancelled {
            await refresh()
            let isWorthRetrying = failures > 0 && error?.canRetry == true
            // Suspending the app doesn't stop this clock, so it asks again as soon as it's back
            try? await Task.sleep(for: isWorthRetrying ? min(interval, Self.retry) : interval, clock: .continuous)
        }
    }

    public func refresh() async {
        guard let request else { return }
        asked += 1
        let (key, turn) = (key, asked)
        // Pulling to refresh asks while another answer may be on its way: a late one, or one to an earlier question, is
        // no news
        func isNews() -> Bool { key == self.key && turn > answered }
        do {
            let new = try await request()
            guard isNews() else { return }
            answered = turn
            answer = new
            error = nil
            failures = 0
        } catch let error as RailError {
            guard isNews() else { return }
            self.error = error
            failures += 1
        } catch {
            // Cancelled: nothing to show
        }
    }

    public func retry() {
        error = nil
        attempt += 1
    }
}
