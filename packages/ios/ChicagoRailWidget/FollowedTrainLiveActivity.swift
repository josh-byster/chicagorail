import AppIntents
import ChicagoRailKit
import ChicagoRailWidgetViews
import SwiftUI
import WidgetKit

/// A followed train, on the Lock Screen and in the Dynamic Island.
struct FollowedTrainLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: FollowedTrain.self) { context in
            FollowedTrainCard(context.attributes, moment(context)) { RefreshButton() }
                .activityBackgroundTint(.surface)
                .activitySystemActionForegroundColor(.primary)
                .widgetURL(link(context))
        } dynamicIsland: { context in
            let train = context.attributes
            let moment = moment(context)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading, priority: 1) { FollowedTrainTitle(train) }
                DynamicIslandExpandedRegion(.trailing) {
                    HStack(spacing: 8) {
                        FollowedTrainStatus(moment)
                        RefreshButton()
                    }
                }
                DynamicIslandExpandedRegion(.bottom) { FollowedTrainRide(train, moment, size: 38) }
            } compactLeading: {
                FollowedTrainIslandLine(train)
            } compactTrailing: {
                FollowedTrainIslandWait(train, moment)
            } minimal: {
                FollowedTrainIslandWait(train, moment, isAlone: true)
            }
            .keylineTint(Color(train.line.color))
            .widgetURL(link(context))
        }
    }

    private func moment(_ context: ActivityViewContext<FollowedTrain>) -> FollowedTrainMoment {
        context.attributes.moment(context.state, now: Date(), isStale: context.isStale)
    }

    private func link(_ context: ActivityViewContext<FollowedTrain>) -> URL {
        RailLink.train(context.attributes.run).appURL
    }
}

private struct RefreshButton: View {
    var body: some View {
        Button(intent: RefreshFollowedTrain()) { RefreshGlyph() }
            .buttonStyle(.plain)
    }
}
