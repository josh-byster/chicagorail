import ChicagoRailKit
import SwiftUI

/// A line's name on its color.
struct LineTile: View {
    let line: LineBadge

    var body: some View {
        Text(line.text)
            .font(.caption2.weight(.bold))
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .padding(.horizontal, 4)
            .frame(width: 48)
            .frame(minHeight: 26)
            .lineField(line.color)
            .clipShape(.rect(cornerRadius: 7))
    }
}

/// How long until a train: the number large, its unit small.
struct WaitText: View {
    let wait: GlanceWait
    var size: CGFloat
    /// Canceled: the time it would have been
    var isOff = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: size * 0.1) {
            switch wait {
            case .now(let word): number(word)
            case .minutes(let minutes): number("\(minutes)"); unit("min")
            case .clock(let digits, let period, _): number(digits); unit(period)
            }
        }
        .lineLimit(1)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(wait.text)
    }

    private func number(_ text: String) -> some View {
        Text(text)
            .font(.system(size: size, weight: .bold))
            .tracking(size * -0.03)
            .monospacedDigit()
            .strikethrough(isOff)
            .contentTransition(.numericText(countsDown: true))
    }

    private func unit(_ text: String) -> some View {
        Text(text).font(.system(size: max(10, size * 0.42), weight: .semibold))
    }
}

/// "Live", "Scheduled", "As of 5:09 PM", and whether the phone was offline.
struct FreshnessText: View {
    let freshness: GlanceMoment.Freshness
    let isOffline: Bool
    /// Only what isn't as it should be
    var isShort = false

    var body: some View {
        HStack(spacing: 4) {
            if isOffline {
                Image(systemName: "wifi.slash").accessibilityLabel("Offline")
            } else if freshness == .live {
                Circle().fill(Color.live).frame(width: 6, height: 6).accessibilityLabel("Live")
            }
            if let text { Text(text) }
        }
        .font(.caption2.weight(.medium))
        .lineLimit(1)
        .quiet()
    }

    private var text: String? {
        guard isShort else { return freshness.label }
        return if case .asOf(let date) = freshness { "as of \(ChicagoTime.clockDigits(date))" } else { nil }
    }
}

/// The time by the timetable, crossed out, then the time to go by, then how it's running.
struct TimesText: View {
    let timing: Timing
    /// The time isn't said again when it's already the largest thing
    var showsTime = true

    var body: some View {
        text.font(.caption.weight(.medium)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8).quiet()
            .accessibilityLabel(
                [showsTime ? ChicagoTime.clock(timing.expected) : nil, timing.status.label].compactMap(\.self)
                    .joined(separator: ", ")
            )
    }

    private var text: Text {
        let status = Text(timing.status.label).foregroundStyle(Color(timing.status.tone))
        guard showsTime else { return status }
        let time = Text(ChicagoTime.clock(timing.expected))
        guard let replaced = timing.replacedTime else { return Text("\(time)  \(status)") }
        return Text("\(Text(ChicagoTime.clockDigits(replaced)).strikethrough()) \(time)  \(status)")
    }
}

/// Why there are no trains to show, in words.
struct MessageView: View {
    let title: String?
    let message: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Mark(size: 24)
            Spacer(minLength: 4)
            if let title { Text(title).font(.subheadline.weight(.bold)).lineLimit(2) }
            Text(message).font(.caption.weight(.medium)).quiet().minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding(16)
    }
}
