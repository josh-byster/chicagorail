import ChicagoRailFeature
import SwiftUI

@main
struct ChicagoRailApp: App {
    var body: some Scene {
        WindowGroup {
            RootView()
        }
        .backgroundTask(.appRefresh(BackgroundRefresh.id)) { await BackgroundRefresh.run() }
    }
}
