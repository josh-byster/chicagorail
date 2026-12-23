import ChicagoRailKit
import SwiftUI
import WidgetKit

/// The next trains from one station to another.
struct TripWidgetView: View {
    let entry: GlanceEntry
    let family: WidgetFamily

    /// How many trains each size has room for
    nonisolated static func choice(_ family: WidgetFamily) -> GlanceChoice {
        switch family {
        case .systemMedium: .board(5)
        case .systemSmall, .accessoryRectangular: .running(3)
        default: .running(1)
        }
    }

    var body: some View {
        switch family {
        case .accessoryCircular, .accessoryInline, .accessoryRectangular:
            AccessoryView(entry: entry, family: family)
        default:
            if case .trains(let moment, let isOffline) = entry.content, let next = moment.next {
                if family == .systemSmall {
                    NextTrain(row: next, moment: moment, origin: origin, destination: entry.place?.name ?? "", isOffline: isOffline, showsLater: true)
                } else {
                    medium(moment, next, isOffline)
                }
            } else {
                MessageView(title: entry.place?.name, message: message)
            }
        }
    }

    private var origin: String {
        if case .trip(let from, _) = entry.place { from.shortName } else { "" }
    }

    private var message: String {
        // Every train still to come is canceled
        if case .trains = entry.content { "The next trains are canceled." } else { entry.message ?? "" }
    }

    private func medium(_ moment: GlanceMoment, _ next: GlanceRow, _ isOffline: Bool) -> some View {
        HStack(spacing: 0) {
            Link(destination: next.link) {
                NextTrain(row: next, moment: moment, origin: origin, destination: entry.place?.name ?? "", isOffline: isOffline, showsLater: false)
            }
            .frame(width: 164)
            Rectangle().fill(Color.hairline).frame(width: 1).padding(.vertical, 14)
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text("Other trains").font(.caption2.weight(.medium)).quiet()
                    Spacer(minLength: 0)
                }
                .frame(height: 16)
                ViewThatFits(in: .vertical) {
                    others(moment, next, 3)
                    others(moment, next, 2)
                    others(moment, next, 1)
                }
                .frame(maxHeight: .infinity)
            }
            .padding(14)
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }

    private func others(_ moment: GlanceMoment, _ next: GlanceRow, _ count: Int) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(moment.rows.filter { $0.id != next.id }.prefix(count)) { row in
                Link(destination: row.link) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(row.clock)
                            .font(.headline.weight(.bold)).monospacedDigit().strikethrough(row.train.timing.isOff)
                            .lineLimit(1).minimumScaleFactor(0.7)
                            .modifier(QuietIf(isQuiet: row.train.timing.isOff))
                        TimesText(timing: row.train.timing, showsTime: false)
                    }
                    .frame(maxWidth: .infinity, minHeight: 34, maxHeight: .infinity, alignment: .leading)
                    .foregroundStyle(Color.primary)
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }
}

/// The train to catch: when it leaves, as large as it goes.
private struct NextTrain: View {
    let row: GlanceRow
    let moment: GlanceMoment
    let origin: String
    let destination: String
    let isOffline: Bool
    /// The times of the trains after it, where there's nowhere else for them
    let showsLater: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 10) {
                LineBar(line: row.train.line)
                VStack(alignment: .leading, spacing: 0) {
                    Text(destination)
                        .font(.subheadline.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8)
                    CompactName(origin, before: "from ")
                        .font(.caption2.weight(.medium)).lineLimit(1).minimumScaleFactor(0.8).quiet()
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            WaitText(wait: row.wait, size: 44).minimumScaleFactor(0.6).widgetAccentable()
            Text(times).font(.caption.weight(.semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            footnote.font(.caption2.weight(.semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8).quiet()
        }
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(Color.primary)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .accessibilityElement(children: .combine)
    }

    /// "5:15 – 6:01 PM"
    private var times: String {
        let leaves = row.train.timing.expected
        guard let arrives = row.train.arrival?.expected else { return row.clock }
        let start = ChicagoTime.period(leaves) == ChicagoTime.period(arrives)
            ? ChicagoTime.clockDigits(leaves) : ChicagoTime.clock(leaves)
        return "\(start) – \(ChicagoTime.clock(arrives))"
    }

    /// What most changes what a rider would do: a canceled train, then a late one, then how old this is
    private var footnote: Text {
        if let missed = moment.missedTrain {
            let word = missed.train.timing.status == .canceled ? "canceled" : "not stopping"
            return Text("\(ChicagoTime.clock(missed.train.timing.scheduled)) \(word)").foregroundStyle(Color(.bad))
        }
        let status = row.train.timing.status
        let running = Text(status.label).foregroundStyle(Color(status.tone))
        if case .asOf(let date) = moment.freshness {
            let age = "as of \(ChicagoTime.clock(date))"
            if isOffline { return Text("Offline, \(age)") }
            return status.isNews ? Text("\(running) \(age)") : Text(moment.freshness.label)
        }
        let later = moment.rows.drop { $0.id != row.id }.dropFirst().filter { !$0.train.timing.isOff }.prefix(2)
        guard showsLater, !status.isNews, !later.isEmpty else { return running }
        return Text("then \(later.map { ChicagoTime.clockDigits($0.train.timing.expected) }.joined(separator: ", "))")
    }
}

extension GlanceMoment {
    /// The first that can be taken
    var next: GlanceRow? { rows.first { !$0.train.timing.isOff } }

    /// One before it that can't
    var missedTrain: GlanceRow? { missed ?? rows.first.flatMap { $0.train.timing.isOff ? $0 : nil } }
}
