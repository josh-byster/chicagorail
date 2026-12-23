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

    // MARK: Small: the next two trains, their waits as large as they go

    private func small(_ moment: GlanceMoment, _ isOffline: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                CompactName(entry.place?.name ?? "").font(.footnote.weight(.bold)).lineLimit(1).minimumScaleFactor(0.85)
                Spacer(minLength: 0)
                if moment.freshness == .live { FreshnessText(freshness: .live, isOffline: isOffline, isShort: true) }
            }
            if moment.freshness != .live { FreshnessText(freshness: moment.freshness, isOffline: isOffline) }
            Spacer(minLength: 4).frame(maxHeight: 8)
            ForEach(moment.rows) { row in
                HStack(spacing: 10) {
                    LineBar(line: row.train.line)
                    VStack(alignment: .leading, spacing: 0) {
                        CompactName(row.train.destination).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                        WaitText(wait: row.wait, size: 28).minimumScaleFactor(0.7).widgetAccentable()
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: 54, alignment: .leading)
                .padding(.bottom, row.id == moment.rows.last?.id ? 0 : 5)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(row.train.line.text), \(row.train.destination), \(row.wait.phrase)")
            }
            Spacer(minLength: 0)
        }
        .padding(14)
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
        // Any larger and the medium one has room for a single train
        .dynamicTypeSize(...(family == .systemLarge ? DynamicTypeSize.accessibility1 : .xxxLarge))
    }

    private func rows(_ moment: GlanceMoment, _ count: Int) -> some View {
        VStack(spacing: 0) {
            ForEach(moment.rows.prefix(count)) { row in
                Link(destination: row.link) { BoardRow(row: row, isLive: moment.freshness == .live) }
                    .frame(minHeight: 34, maxHeight: family == .systemLarge ? 52 : .infinity)
            }
            if family == .systemLarge, moment.rows.count < 6 { Spacer(minLength: 0) }
        }
    }
}

/// One train on a board: where it goes, its line, how it's running, and how long until it's here.
struct BoardRow: View {
    let row: GlanceRow
    /// What the board says of its trains, so that an L train that's only scheduled says so
    let isLive: Bool

    var body: some View {
        HStack(spacing: 11) {
            LineBar(line: row.train.line).frame(maxHeight: 32)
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
        .foregroundStyle(Color.primary)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var detail: some View {
        if row.train.isL, !row.train.timing.isOff {
            Text("\(row.train.line.text)  \(row.then ?? row.clock)\(isLive && !row.isLiveNow ? "  Scheduled" : "")")
                .font(.caption.weight(.medium)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.75).quiet()
        } else if case .clock(_, _, let day) = row.wait {
            // The time is already the largest thing
            HStack(spacing: 5) {
                if let day { Text(day).font(.caption.weight(.medium)).quiet() }
                TimesText(line: row.train.line, timing: row.train.timing, showsTime: false)
            }
        } else {
            TimesText(line: row.train.line, timing: row.train.timing)
        }
    }
}

struct QuietIf: ViewModifier {
    let isQuiet: Bool

    func body(content: Content) -> some View {
        if isQuiet { content.quiet() } else { content }
    }
}

extension GlanceRow {
    var link: URL { RailLink.train(train.run).appURL }
}

extension GlancePlace {
    /// "Naperville"
    var name: String {
        switch self {
        case .station(let station, _): station.shortName
        case .trip(_, let to): to.shortName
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
        case .nothingPicked: "Touch and hold, then Edit Widget, to choose what it shows."
        }
    }
}
