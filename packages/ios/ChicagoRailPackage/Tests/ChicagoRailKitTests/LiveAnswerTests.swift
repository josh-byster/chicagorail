import ChicagoRailFixtures
@testable import ChicagoRailKit
import Foundation
import Testing

/// Answers that are kept up while they're on screen
@MainActor
@Suite struct LiveAnswerTests {
    /// Answers in whatever order the test says
    private final class Turns {
        private var waiting: [Int: CheckedContinuation<String, any Error>] = [:]
        private(set) var count = 0

        func ask() async throws -> String {
            count += 1
            let turn = count
            return try await withCheckedThrowingContinuation { waiting[turn] = $0 }
        }

        func answer(_ turn: Int, _ text: String) { waiting.removeValue(forKey: turn)?.resume(returning: text) }
        func fail(_ turn: Int, _ error: RailError) { waiting.removeValue(forKey: turn)?.resume(throwing: error) }
    }

    private func until(_ isSo: () -> Bool) async {
        for _ in 0..<2000 where !isSo() { try? await Task.sleep(for: .milliseconds(1)) }
        #expect(isSo())
    }

    @Test func anAnswerThatComesAfterANewerOneIsNoNews() async {
        let (live, turns) = (Live<String>(), Turns())
        let keeping = Task { await live.keep("a", every: .seconds(60), from: api) { _ in try await turns.ask() } }
        await until { turns.count == 1 }
        // Pulled to refresh while the first is on its way
        let pulled = Task { await live.refresh() }
        await until { turns.count == 2 }
        turns.answer(2, "newer")
        await pulled.value
        turns.answer(1, "older")
        try? await Task.sleep(for: .milliseconds(20))
        #expect(live.answer == "newer")
        keeping.cancel()
    }

    @Test func anAnswerToAnEarlierQuestionIsNotShownForTheNewOne() async {
        let (live, today, tomorrow) = (Live<String>(), Turns(), Turns())
        let first = Task { await live.keep("today", every: .seconds(60), from: api) { _ in try await today.ask() } }
        await until { today.count == 1 }
        let pulled = Task { await live.refresh() }
        await until { today.count == 2 }
        first.cancel()
        let second = Task { await live.keep("tomorrow", every: .seconds(60), from: api) { _ in try await tomorrow.ask() } }
        await until { tomorrow.count == 1 }
        today.answer(2, "today's")
        await pulled.value
        #expect(live.answer == nil)
        tomorrow.answer(1, "tomorrow's")
        await until { live.answer != nil }
        #expect(live.answer == "tomorrow's")
        today.answer(1, "today's")
        second.cancel()
    }

    @Test func failingKeepsTheLastAnswerAndCountsUntilThereIsOne() async {
        let (live, turns) = (Live<String>(), Turns())
        let keeping = Task { await live.keep("a", every: .seconds(60), from: api) { _ in try await turns.ask() } }
        await until { turns.count == 1 }
        turns.answer(1, "first")
        await until { live.answer != nil }
        for (turn, failures) in [(2, 1), (3, 2)] {
            let again = Task { await live.refresh() }
            await until { turns.count == turn }
            turns.fail(turn, .offline)
            await again.value
            #expect(live.answer == "first" && live.error == .offline && live.failures == failures)
        }
        let again = Task { await live.refresh() }
        await until { turns.count == 4 }
        turns.answer(4, "second")
        await again.value
        #expect(live.answer == "second" && live.error == nil && live.failures == 0)
        keeping.cancel()
    }

    // MARK: Remembered

    private func offline(_ cache: any AnswerCache, at now: Date) -> RailAPI {
        RailAPI(transport: FixtureTransport(isOffline: true), clock: .fixed(now), cache: cache)
    }

    @Test func whatWasLastHeardIsShownUntilThereIsAnAnswer() async throws {
        let cache = MemoryCache()
        _ = try await RailAPI(transport: FixtureTransport(), clock: Fixtures.clock, cache: cache).board(at: "CUS")
        let live = Live<Board>()
        let api = offline(cache, at: Fixtures.now.adding(minutes: 10))
        let keeping = Task { await live.keep("CUS", every: .seconds(60), from: api) { try await $0.board(at: "CUS") } }
        await until { live.failures == 1 }
        #expect(live.answer?.station.id == "CUS")
        #expect(live.answer?.freshness(now: api.clock.now) == "Live · updated 10m ago")
        keeping.cancel()
    }

    @Test func whatIsTooOldIsForgotten() async throws {
        let cache = MemoryCache()
        let online = RailAPI(transport: FixtureTransport(), clock: Fixtures.clock, cache: cache)
        _ = try await (online.board(at: "CUS"), online.vehicles(.metra))
        let soon = try #require(offline(cache, at: Fixtures.now.adding(minutes: 1)).remembered)
        _ = try await (soon.board(at: "CUS"), soon.vehicles(.metra))
        // A train has moved on long before a board is out of date
        let later = try #require(offline(cache, at: Fixtures.now.adding(minutes: 5)).remembered)
        _ = try await later.board(at: "CUS")
        await #expect(throws: RailError.self) { try await later.vehicles(.metra) }
        let muchLater = try #require(offline(cache, at: Fixtures.now.adding(minutes: 90)).remembered)
        await #expect(throws: RailError.self) { try await muchLater.board(at: "CUS") }
        // Another day's board is another question
        await #expect(throws: RailError.self) { try await soon.board(at: "CUS", day: Fixtures.day.adding(days: 1)) }
    }

    @Test func errorsAreNotRemembered() async throws {
        let cache = MemoryCache()
        let api = RailAPI(transport: FixtureTransport(), clock: Fixtures.clock, cache: cache)
        await #expect(throws: RailError.self) { try await api.train(tripID: "NOPE") }
        #expect(cache.count == 0)
    }

    /// They're asked for by the minute, but it's one question
    @Test func trainsThatHaveLeftAreRemembered() async throws {
        let cache = MemoryCache()
        let online = RailAPI(transport: FixtureTransport(), clock: Fixtures.clock, cache: cache)
        let left = try await online.tripsUnderway(from: "CUS", to: "NAPERVILLE").underway(now: Fixtures.now)
        _ = try await online.trips(from: "CUS", to: "NAPERVILLE")
        let later = Fixtures.now.adding(minutes: 5)
        let remembered = try #require(offline(cache, at: later).remembered)
        let still = try await remembered.tripsUnderway(from: "CUS", to: "NAPERVILLE").underway(now: later)
        // 1253 has got to Naperville since
        #expect(left.count == 5 && still.map(\.train.number) == ["1263", "1261", "1259", "1251"])
        #expect(cache.count == 2)
    }

    @Test func filesKeepAnswersUntilTheyAreOld() throws {
        let files = AnswerFiles(folder: "test-\(UUID().uuidString)")
        files.set(Data("x".utf8), forKey: "api.chicagorail.app_v1_trips?origin=CUS&destination=A%20B")
        #expect(files.data(forKey: "api.chicagorail.app_v1_trips?origin=CUS&destination=A%20B") == Data("x".utf8))
        files.removeOlder(than: 60)
        #expect(files.data(forKey: "api.chicagorail.app_v1_trips?origin=CUS&destination=A%20B") != nil)
        files.removeOlder(than: -60)
        #expect(files.data(forKey: "api.chicagorail.app_v1_trips?origin=CUS&destination=A%20B") == nil)
    }
}
