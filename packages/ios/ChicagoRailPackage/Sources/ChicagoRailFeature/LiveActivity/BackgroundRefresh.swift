import BackgroundTasks
import ChicagoRailKit
import Foundation

/// Asks how a followed train is doing now and then while the app is out of sight, and takes it off the Lock Screen when
/// it has arrived. The system decides when, if at all, so what's shown doesn't count on it.
public enum BackgroundRefresh {
    /// In `Config/Info.plist` too
    public static let id = "com.chicagorail.app.followed-train"
    private static let interval: TimeInterval = 10 * 60

    /// Asks the system for a turn, while there's a train to follow
    static func schedule() {
        guard FollowedTrainActivity.current != nil else { return BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: id) }
        let request = BGAppRefreshTaskRequest(identifier: id)
        request.earliestBeginDate = Date(timeIntervalSinceNow: interval)
        try? BGTaskScheduler.shared.submit(request)
    }

    /// What to do with it
    public static func run() async {
        await FollowedTrainActivity.refresh()
        schedule()
    }
}
