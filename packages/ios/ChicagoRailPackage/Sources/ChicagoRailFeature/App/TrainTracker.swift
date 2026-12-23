import ChicagoRailKit
import SwiftUI

/// Follows one train outside the app, in a Live Activity. The app gives one to `RootView`:
///
///     RootView().environment(\.trainTracker, …)
///
/// Without one, a train has no "Track" button. Make it `@Observable`, so the button follows `tracked`.
@MainActor
public protocol TrainTracker: AnyObject, Sendable {
    /// Whether the rider lets the app show Live Activities, so there's a point in offering one
    var isAvailable: Bool { get }
    /// The train being followed
    var tracked: RunID? { get }
    func track(_ train: TrainRun) async throws
    func stop() async
}

extension EnvironmentValues {
    @Entry public var trainTracker: (any TrainTracker)?
}
