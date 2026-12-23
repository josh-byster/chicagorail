import SwiftUI
import WidgetKit

@main
struct ChicagoRailWidgetBundle: WidgetBundle {
    var body: some Widget {
        StationWidget()
        TripWidget()
        FollowedTrainLiveActivity()
    }
}
