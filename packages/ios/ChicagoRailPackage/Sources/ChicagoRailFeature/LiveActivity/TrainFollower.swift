import ChicagoRailKit
import Foundation
import Observation

/// Follows one train on the Lock Screen and in the Dynamic Island, for as long as the app can run.
///
///     Button(follower.isFollowing(run.id) ? "Stop following" : "Follow") {
///         Task { try await follower.toggle(run, boarding: nil, exiting: nil) }
///     }
///
/// There's no server to push updates, so once the app is suspended it hears nothing: what's shown is built to stay
/// true without them (`FollowedTrain`), and its refresh button asks again.
@MainActor
@Observable
public final class TrainFollower {
    /// The train being followed, or nil
    public private(set) var following: FollowedTrain?

    @ObservationIgnored private let api: RailAPI
    @ObservationIgnored private var updates: Task<Void, Never>?

    /// Picks up a train followed before the app was closed
    public init(api: RailAPI) {
        self.api = api
        following = FollowedTrainActivity.current
        keepUp()
    }

    /// The rider allows Live Activities; without that, don't offer to follow
    public var isAvailable: Bool { FollowedTrainActivity.isAllowed }

    public func isFollowing(_ run: RunID) -> Bool { following?.run == run }

    /// Starts following a train in place of any other, or stops.
    /// - Parameters:
    ///   - boarding: the rider's stop, when they came from a station or a trip
    ///   - exiting: where they get off, when they came from a trip
    public func toggle(_ run: TrainRun, boarding: TrainStop? = nil, exiting: TrainStop? = nil) async throws {
        if isFollowing(run.id) { return await stop() }
        let train = FollowedTrain(run, boarding: boarding, exiting: exiting)
        guard let state = train.state(run, now: api.clock.now) else { return }
        try await FollowedTrainActivity.start(train, state, now: api.clock.now)
        following = train
        keepUp()
    }

    public func stop() async {
        updates?.cancel()
        following = nil
        await FollowedTrainActivity.stop()
    }

    /// When the app comes back to the front: the rider may have dismissed it meanwhile, and it's out of date
    public func refresh() async {
        following = await FollowedTrainActivity.refresh(api) ? FollowedTrainActivity.current : nil
        keepUp()
    }

    /// Asks again as often as a train's screen does. Suspended along with the app.
    private func keepUp() {
        updates?.cancel()
        guard following != nil else { return }
        updates = Task { [weak self, api] in
            while true {
                do { try await Task.sleep(for: RailAPI.Refresh.times) } catch { return }
                guard await FollowedTrainActivity.refresh(api) else { break }
            }
            // Another may have been followed meanwhile
            guard !Task.isCancelled else { return }
            self?.following = nil
        }
    }
}
