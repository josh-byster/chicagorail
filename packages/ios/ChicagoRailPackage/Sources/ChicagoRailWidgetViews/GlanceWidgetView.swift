import ChicagoRailKit
import SwiftUI
import WidgetKit

extension GlanceEntry: TimelineEntry {}

/// Every widget Chicago Rail has, for the widget extension to show.
public struct GlanceWidgetView: View {
    public enum Kind: Sendable {
        case station, trip

        /// How many trains each size has room for
        public func choice(_ family: WidgetFamily) -> GlanceChoice {
            self == .station ? StationWidgetView.choice(family) : TripWidgetView.choice(family)
        }

        public func sample(now: Date) -> Glance {
            self == .station ? .sampleStation(now: now) : .sampleTrip(now: now)
        }
    }

    private let kind: Kind
    private let entry: GlanceEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var renderingMode

    public init(_ kind: Kind, entry: GlanceEntry) {
        self.kind = kind
        self.entry = entry
    }

    public var body: some View {
        GlanceContent(kind: kind, entry: entry, family: family)
            .environment(\.look, renderingMode == .fullColor ? .color : .tinted)
            .widgetURL(entry.place?.link.appURL)
            .containerBackground(Color.surface, for: .widget)
    }
}

/// The same with its size given, which outside a widget has to be
struct GlanceContent: View {
    let kind: GlanceWidgetView.Kind
    let entry: GlanceEntry
    let family: WidgetFamily

    var body: some View {
        switch kind {
        case .station: StationWidgetView(entry: entry, family: family)
        case .trip: TripWidgetView(entry: entry, family: family)
        }
    }
}
