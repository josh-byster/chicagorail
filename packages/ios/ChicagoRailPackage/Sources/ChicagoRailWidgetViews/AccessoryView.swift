import ChicagoRailKit
import SwiftUI
import WidgetKit

/// The Lock Screen's widgets: one color, small, and read from arm's length, so the wait and little else.
struct AccessoryView: View {
    let entry: GlanceEntry
    let family: WidgetFamily

    var body: some View {
        switch family {
        case .accessoryCircular: circular
        case .accessoryInline: inline
        default: rectangular
        }
    }

    private var rows: [GlanceRow] {
        if case .trains(let moment, _) = entry.content { moment.rows } else { [] }
    }

    private var place: String { entry.place?.name ?? "Chicago Rail" }

    private var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            if let row = rows.first {
                VStack(spacing: -1) {
                    Text(row.train.line.text).font(.system(size: 10, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        .frame(maxWidth: 38)
                    Text(row.wait.number)
                        .font(.system(size: 23, weight: .bold)).tracking(-0.5).monospacedDigit()
                        .lineLimit(1).minimumScaleFactor(0.55).frame(maxWidth: 48)
                        .widgetAccentable()
                    Text(row.wait.unit).font(.system(size: 10, weight: .semibold))
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(row.train.destination) \(row.wait.phrase)")
            } else {
                Mark(size: 26).widgetAccentable()
            }
        }
        .clipShape(.circle)
    }

    private var inline: some View {
        Label {
            if let row = rows.first { Text("\(name(row)) \(row.wait.phrase)") } else { Text(shortMessage) }
        } icon: {
            Image(systemName: "tram.fill")
        }
    }

    @ViewBuilder private var rectangular: some View {
        VStack(alignment: .leading, spacing: 1) {
            if rows.isEmpty {
                Text(place).font(.headline).lineLimit(1).widgetAccentable()
                Text(shortMessage).font(.caption).lineLimit(2)
            } else if case .trip = entry.place, let next = rows.first {
                HStack(alignment: .firstTextBaseline) {
                    Text(place).font(.headline).lineLimit(1)
                    Spacer(minLength: 2)
                    age
                }
                WaitText(wait: next.wait, size: 25).widgetAccentable()
                Text(later(next)).font(.caption.weight(.medium)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
            } else {
                HStack(alignment: .firstTextBaseline) {
                    Text(place).font(.caption.weight(.semibold)).lineLimit(1)
                    Spacer(minLength: 2)
                    age
                }
                .foregroundStyle(.secondary)
                ForEach(rows) { row in
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(row.train.destination).font(.headline.weight(.medium)).lineLimit(1).minimumScaleFactor(0.8)
                        Spacer(minLength: 2)
                        WaitText(wait: row.wait, size: 19).widgetAccentable().layoutPriority(1)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .dynamicTypeSize(...DynamicTypeSize.large)
    }

    /// When these times were known, once that's a while ago
    @ViewBuilder private var age: some View {
        if case .trains(let moment, let isOffline) = entry.content {
            if isOffline {
                Image(systemName: "wifi.slash").font(.caption2).accessibilityLabel("Offline")
            } else if case .asOf(let date) = moment.freshness {
                Text("as of \(ChicagoTime.clockDigits(date))").font(.caption2).foregroundStyle(.secondary)
            }
        }
    }

    /// "at 5:14, then 5:34", or first what's wrong
    private func later(_ next: GlanceRow) -> String {
        if case .trains(let moment, _) = entry.content, let missed = moment.missed {
            return "\(ChicagoTime.clock(missed.train.timing.scheduled)) \(missed.train.timing.status == .canceled ? "canceled" : "not stopping")"
        }
        if next.train.timing.status.isNews { return "\(next.train.timing.status.label), \(next.clock)" }
        let then = rows.dropFirst().map { ChicagoTime.clockDigits($0.train.timing.expected) }
        if case .clock = next.wait { return then.isEmpty ? next.train.timing.status.label : "then \(then.joined(separator: ", "))" }
        return then.isEmpty ? next.clock : "\(ChicagoTime.clockDigits(next.train.timing.expected)), then \(then.joined(separator: ", "))"
    }

    private func name(_ row: GlanceRow) -> String {
        if case .trip = entry.place { place } else { row.train.destination }
    }

    private var shortMessage: String {
        switch entry.content {
        case .trains, .noTrains: "No trains"
        case .problem(.offline): "Offline"
        case .problem: "Can’t load trains"
        case .nothingPicked: "Touch and hold to choose"
        }
    }
}

extension GlanceWait {
    /// "4", "Due", "5:14"
    var number: String {
        switch self {
        case .now(let word): word
        case .minutes(let minutes): "\(minutes)"
        case .clock(let digits, _, _): digits
        }
    }

    /// "min", "PM"
    var unit: String {
        switch self {
        case .now: ""
        case .minutes: "min"
        case .clock(_, let period, _): period
        }
    }
}
