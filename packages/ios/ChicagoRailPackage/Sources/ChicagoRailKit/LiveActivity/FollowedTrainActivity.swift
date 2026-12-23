#if os(iOS)
import ActivityKit
import Foundation

extension FollowedTrain: ActivityAttributes {
    public typealias ContentState = State
}

/// The one Live Activity there is, if any. The app and the refresh button on the Lock Screen both go through this.
public enum FollowedTrainActivity {
    /// The train being followed now
    public static var current: FollowedTrain? { running.first?.attributes }

    /// The rider allows Live Activities
    public static var isAllowed: Bool { ActivityAuthorizationInfo().areActivitiesEnabled }

    /// Follows a train instead of any other. Throws when the system won't show another Live Activity.
    public static func start(_ train: FollowedTrain, _ state: FollowedTrain.State, now: Date) async throws {
        await stop()
        _ = try Activity.request(attributes: train, content: content(train, state, now: now))
    }

    public static func stop() async {
        for activity in running { await activity.end(nil, dismissalPolicy: .immediate) }
    }

    /// Asks how the train is doing and shows it. Without an answer everything stays as it was, saying how old it is.
    /// - Returns: whether there's still a train to follow
    @discardableResult
    public static func refresh(_ api: RailAPI = RailAPI()) async -> Bool {
        guard let activity = running.first else { return false }
        let train = activity.attributes
        if let run = try? await api.train(train.run), train.state(run, now: api.clock.now) != nil {
            return await show(run, now: api.clock.now)
        }
        guard !Task.isCancelled, train.isPast(activity.content.state, now: api.clock.now) else { return true }
        await activity.end(nil, dismissalPolicy: .immediate)
        return false
    }

    /// Shows an answer the app already has, if it's about the train being followed
    /// - Returns: whether there's still a train to follow
    @discardableResult
    public static func show(_ run: TrainRun, now: Date) async -> Bool {
        guard let activity = running.first else { return false }
        let train = activity.attributes
        guard train.run == run.id, let state = train.state(run, now: now) else { return true }
        // An older answer can arrive after a newer one
        guard state.asOf >= activity.content.state.asOf else { return true }
        let content = content(train, state, now: now)
        guard state.isDone else {
            await activity.update(content)
            return true
        }
        let dismissal = train.dismissal(state, now: now)
        await activity.end(content, dismissalPolicy: dismissal > now ? .after(dismissal) : .immediate)
        return false
    }

    private static var running: [Activity<FollowedTrain>] {
        Activity<FollowedTrain>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    }

    private static func content(
        _ train: FollowedTrain, _ state: FollowedTrain.State, now: Date
    ) -> ActivityContent<FollowedTrain.State> {
        ActivityContent(state: state, staleDate: train.staleDate(state, now: now))
    }
}
#endif
