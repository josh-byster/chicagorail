import AppIntents
import ChicagoRailKit
import ChicagoRailWidgetViews
import WidgetKit

/// A widget's settings, which come down to what it's about.
protocol GlanceIntent {
    /// Nil when nothing is saved or chosen
    var place: GlancePlace? { get }
}

/// Feeds both widgets. When to draw and when to ask again is `GlanceTimeline`'s.
struct GlanceProvider<Intent: WidgetConfigurationIntent & GlanceIntent>: AppIntentTimelineProvider {
    let kind: GlanceWidgetView.Kind

    func placeholder(in context: Context) -> GlanceEntry { sample(context) }

    func snapshot(for intent: Intent, in context: Context) async -> GlanceEntry {
        // In the gallery with nothing saved, an example says more than "nothing saved"
        guard !context.isPreview || intent.place != nil else { return sample(context) }
        return await load(intent, context).entries[0]
    }

    func timeline(for intent: Intent, in context: Context) async -> Timeline<GlanceEntry> {
        let timeline = await load(intent, context)
        let isDone = timeline.refreshAt == .distantFuture
        return Timeline(entries: timeline.entries, policy: isDone ? .never : .after(timeline.refreshAt))
    }

    private func load(_ intent: Intent, _ context: Context) async -> GlanceTimeline {
        await GlanceLoader().timeline(for: intent.place, showing: kind.choice(context.family))
    }

    private func sample(_ context: Context) -> GlanceEntry {
        let now = Date()
        let glance = kind.sample(now: now)
        return GlanceEntry(
            date: now, place: glance.place,
            content: .trains(glance.moment(at: now, showing: kind.choice(context.family)), isOffline: false)
        )
    }
}
