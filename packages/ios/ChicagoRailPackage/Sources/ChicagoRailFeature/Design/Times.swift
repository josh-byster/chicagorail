import ChicagoRailKit
import SwiftUI

/// A wait or a time with its number large and its unit small. The digits roll as they change.
struct FigureText: View {
    let figure: Figure
    @ScaledMetric private var size: Double
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// `size`: of the number, in points at the usual text size. It grows with the text size, but less than the
    /// rest does when it's already large.
    init(_ figure: Figure, size: Double) {
        self.figure = figure
        _size = ScaledMetric(wrappedValue: size, relativeTo: size >= 30 ? .largeTitle : .body)
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: size * 0.08) {
            Text(figure.value)
                .font(.system(size: size, weight: .semibold))
                .tracking(-size * 0.03)
                .contentTransition(.numericText(countsDown: true))
            if let unit = figure.unit {
                Text(unit).font(.system(size: max(13, size * 0.42), weight: .semibold))
            }
        }
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .animation(reduceMotion ? nil : .snappy, value: figure)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(figure.text)
    }
}

/// Text whose digits roll when it changes: "in 4 min", "5:42 PM"
struct Ticking: View {
    let text: String
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .monospacedDigit()
            .contentTransition(.numericText())
            .animation(reduceMotion ? nil : .snappy, value: text)
    }
}

/// When a train is expected, with the timetable's time crossed out before it when that's different
struct TimeText: View {
    let timing: Timing

    var body: some View {
        HStack(spacing: 5) {
            if let replaced = timing.replacedTime {
                Text(ChicagoTime.clock(replaced)).strikethrough().fontWeight(.regular).foregroundStyle(Palette.quiet)
            }
            Ticking(ChicagoTime.clock(timing.expected)).strikethrough(timing.isOff)
        }
        .monospacedDigit()
        .lineLimit(1)
    }
}

/// The second line of a train's row, "BNSF 1265 · 2 min late": how it's running is said only when that's not as planned
struct TrainDetails: View {
    let text: String
    let news: String?
    let tone: RunningStatus.Tone

    init(_ text: String, status: RunningStatus, news: String? = nil) {
        self.text = text
        self.news = news ?? (status.isNews ? status.label : nil)
        tone = status.tone
    }

    var body: some View {
        Group {
            if let news {
                let colored = Text(news).fontWeight(.medium).foregroundStyle(tone.color)
                if text.isEmpty { colored } else { Text("\(text) · \(colored)") }
            } else {
                Text(text)
            }
        }
        .font(.footnote)
        .monospacedDigit()
        .foregroundStyle(Palette.quiet)
    }
}

/// How a train is running, in words and their color
struct StatusText: View {
    let status: RunningStatus

    var body: some View {
        HStack(spacing: 5) {
            if status == .live { LiveDot() }
            Text(status.label)
                .foregroundStyle(status == .live ? Palette.quiet : status.tone.color)
                .fontWeight(status.isNews ? .medium : .regular)
        }
        .lineLimit(1)
    }
}

/// Timed from where the train really is
struct LiveDot: View {
    var color = Palette.good

    var body: some View {
        Circle().fill(color).frame(width: 7, height: 7).accessibilityHidden(true)
    }
}

/// Whether an answer is live, and how old it is once that matters
struct Freshness<Answer: LiveAnswer>: View {
    let answer: Answer?

    var body: some View {
        Clocked { now in
            HStack(spacing: 6) {
                if let answer {
                    LiveDot(color: answer.isStale(now: now) ? Palette.warning : answer.isLive ? Palette.good : Palette.quiet)
                }
                Text(answer?.freshness(now: now) ?? " ").foregroundStyle(Palette.quiet)
            }
        }
        .font(.subheadline)
    }
}

/// Redraws its content every second with the app's time, for waits and anything else that follows the clock
struct Clocked<Content: View>: View {
    @Environment(Rail.self) private var rail
    @ViewBuilder let content: (Date) -> Content

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { _ in content(rail.now) }
    }
}
