import ChicagoRailKit
import SwiftUI
import WidgetKit

/// A station's next trains, in every size there is.
struct StationWidgetView: View {
    let entry: GlanceEntry
    let family: WidgetFamily

    /// How many trains each size has room for
    nonisolated static func choice(_ family: WidgetFamily) -> GlanceChoice {
        switch family {
        case .systemSmall, .accessoryRectangular: .running(2)
        case .systemMedium: .board(3)
        case .systemLarge: .board(7)
        default: .running(1)
        }
    }

    var body: some View {
        switch family {
        case .accessoryCircular, .accessoryInline, .accessoryRectangular:
            AccessoryView(entry: entry, family: family)
        default:
            home
        }
    }

    @ViewBuilder private var home: some View {
        if case .trains(let moment, let isOffline) = entry.content {
            if family == .systemSmall {
                small(moment, isOffline)
            } else {
                board(moment, isOffline)
            }
        } else {
            MessageView(title: entry.place?.name, message: entry.message ?? "")
        }
    }

    // MARK: Small: a slab for each of the next two trains

    private func small(_ moment: GlanceMoment, _ isOffline: Bool) -> some View {
        VStack(spacing: 2) {
            HStack(spacing: 6) {
                Text(entry.place?.name ?? "").font(.footnote.weight(.bold)).lineLimit(1)
                Spacer(minLength: 0)
                FreshnessText(freshness: moment.freshness, isOffline: isOffline, isShort: true).layoutPriority(1)
            }
            .padding(.horizontal, 14)
            .frame(height: 32, alignment: .bottom)
            .padding(.bottom, 5)
            ForEach(moment.rows) { row in
                VStack(alignment: .leading, spacing: 0) {
                    Text(row.train.destination).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.85)
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        WaitText(wait: row.wait, size: 28)
                            .minimumScaleFactor(0.7)
                            .widgetAccentable()
                        Spacer(minLength: 0)
                        Text(row.isLate ? "Late" : row.train.line.text)
                            .font(.caption2.weight(.bold)).lineLimit(1).minimumScaleFactor(0.7)
                    }
                }
                .padding(.horizontal, 14)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .lineField(row.train.line.color)
                .accessibilityElement(children: .combine)
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }

    // MARK: Medium and large: its board

    private func board(_ moment: GlanceMoment, _ isOffline: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(entry.place?.name ?? "")
                    .font(family == .systemLarge ? .title3.weight(.bold) : .subheadline.weight(.bold)).lineLimit(1)
                Spacer(minLength: 8)
                FreshnessText(freshness: moment.freshness, isOffline: isOffline)
            }
            .padding(.bottom, family == .systemLarge ? 8 : 2)
            // As many as there's room for: fewer when the rider's text is large
            ViewThatFits(in: .vertical) {
                rows(moment, 7)
                rows(moment, 6)
                rows(moment, 5)
                rows(moment, 4)
                rows(moment, 3)
                rows(moment, 2)
                rows(moment, 1)
            }
        }
        .padding(family == .systemLarge ? 16 : 14)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    private func rows(_ moment: GlanceMoment, _ count: Int) -> some View {
        VStack(spacing: 0) {
            ForEach(moment.rows.prefix(count)) { row in
                Link(destination: row.link) { BoardRow(row: row) }
                    .frame(minHeight: 34, maxHeight: family == .systemLarge ? 52 : .infinity)
            }
            if family == .systemLarge, moment.rows.count < 6 { Spacer(minLength: 0) }
        }
    }
}

/// One train on a board: its line, where it goes, how it's running, and how long until it's here.
struct BoardRow: View {
    let row: GlanceRow

    var body: some View {
        HStack(spacing: 10) {
            LineTile(line: row.train.line)
            VStack(alignment: .leading, spacing: 0) {
                Text(row.train.destination).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                detail
            }
            Spacer(minLength: 4)
            WaitText(wait: row.wait, size: 24, isOff: row.train.timing.isOff)
                .modifier(QuietIf(isQuiet: row.train.timing.isOff))
                .widgetAccentable()
                .layoutPriority(1)
        }
        .foregroundStyle(.primary)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var detail: some View {
        if row.train.isL, !row.train.timing.isOff {
            HStack(spacing: 5) {
                if row.isLiveNow { Circle().fill(Color.live).frame(width: 6, height: 6).accessibilityLabel("Live") }
                Text(row.then ?? row.clock)
            }
            .font(.caption.weight(.medium)).monospacedDigit().lineLimit(1).quiet()
        } else if case .clock(_, _, let day) = row.wait {
            // The time is already the largest thing
            HStack(spacing: 5) {
                if let day { Text(day).font(.caption.weight(.medium)).quiet() }
                TimesText(timing: row.train.timing, showsTime: false)
            }
        } else {
            TimesText(timing: row.train.timing)
        }
    }
}

private struct QuietIf: ViewModifier {
    let isQuiet: Bool

    func body(content: Content) -> some View {
        if isQuiet { content.quiet() } else { content }
    }
}

extension GlanceRow {
    var link: URL { RailLink.train(train.run).appURL }
    var isLate: Bool { if case .late = train.timing.status { true } else { false } }
}

extension GlancePlace {
    /// "Naperville"
    var name: String {
        switch self {
        case .station(let station, _): station.shortName
        case .trip(let trip): trip.destination.shortName
        }
    }
}

extension GlanceEntry {
    /// In place of trains
    var message: String? {
        switch content {
        case .trains: nil
        case .noTrains: "No trains today or tomorrow."
        case .problem(let error): error.message
        case .nothingPicked: "Save one in Chicago Rail, or touch and hold to choose."
        }
    }
}
