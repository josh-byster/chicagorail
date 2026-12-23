import ChicagoRailKit
import SwiftUI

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
    /// Just the dot
    var isShort = false

    var body: some View {
        HStack(spacing: 4) {
            if isOffline {
                Image(systemName: "wifi.slash").accessibilityLabel("Offline")
            } else if freshness == .live {
                Circle().fill(Color.good).frame(width: 6, height: 6).accessibilityLabel("Live")
            }
            if !isShort { Text(freshness.label) }
        }
        .font(.caption2.weight(.medium))
        .lineLimit(1)
        .quiet()
    }
}

/// The time by the timetable, crossed out, then the time to go by, then how it's running.
struct TimesText: View {
    /// First, when it needs saying
    var line: LineBadge?
    let timing: Timing
    /// The time isn't said again when it's already the largest thing
    var showsTime = true

    var body: some View {
        // In large text there's less room: how it's running matters more than when it should have come, or its line's name
        ViewThatFits(in: .horizontal) {
            text(line, showsReplaced: true)
            text(line, showsReplaced: false)
            text(nil, showsReplaced: false)
        }
        .font(.caption.weight(.medium)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.75).quiet()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            [line?.text, showsTime ? ChicagoTime.clock(timing.expected) : nil, timing.status.label]
                .compactMap(\.self).joined(separator: ", ")
        )
    }

    private func text(_ line: LineBadge?, showsReplaced: Bool) -> Text {
        let status = Text(timing.status.label).foregroundStyle(Color(timing.status.tone))
        let start = Text(line.map { "\($0.text)  " } ?? "")
        guard showsTime, !timing.isOff else { return Text("\(start)\(status)") }
        let time = Text(ChicagoTime.clock(timing.expected))
        guard showsReplaced, let replaced = timing.replacedTime else { return Text("\(start)\(time)  \(status)") }
        return Text("\(start)\(Text(ChicagoTime.clockDigits(replaced)).strikethrough()) \(time)  \(status)")
    }
}

/// A station's name where there's little room: "Union Station" when "Chicago Union Station" doesn't fit.
struct CompactName: View {
    let name: String
    let start: String

    init(_ name: String, before start: String = "") {
        self.name = name
        self.start = start
    }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            Text(start + name)
            Text(start + name.replacing("Chicago Union", with: "Union"))
        }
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
