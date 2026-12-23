import AppIntents
import ChicagoRailKit

/// The refresh button on a followed train. Being a Live Activity's, the system runs it in the app, in the background,
/// which is the one way to hear about the train without opening it. So it's compiled into both the app and its widgets.
struct RefreshFollowedTrain: LiveActivityIntent {
    static let title: LocalizedStringResource = "Refresh Followed Train"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult {
        await FollowedTrainActivity.refresh()
        return .result()
    }
}
