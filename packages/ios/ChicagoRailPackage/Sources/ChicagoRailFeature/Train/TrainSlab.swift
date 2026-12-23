import ChicagoRailKit
import SwiftUI

/// Where a train is going, and the one thing to know about it now
struct TrainSlab: View {
    let run: TrainRun
    @Environment(Rail.self) private var rail
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.trainTracker) private var tracker

    private var line: Line { run.line }
    private var ink: LineColor.Ink { line.color.ink }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 2) {
                Text(run.goingTo).font(.title.weight(.semibold)).accessibilityAddTraits(.isHeader)
                Text(from).font(.subheadline)
            }
            Rectangle().fill(ink.faint).frame(height: 2)
            Clocked { now in answer(now) }
            if let tracker, tracker.isAvailable, !run.isOver { TrackButton(run: run, tracker: tracker) }
        }
        .foregroundStyle(ink.color)
        .gutter()
        .padding(.top, 8)
        .padding(.bottom, 18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(line.color))
    }

    private var from: String {
        let day = run.day == rail.today || run.isRunning ? "" : " · \(run.day.label(now: rail.now))"
        return "from \(run.origin.station.shortName)\(day)"
    }

    @ViewBuilder private func answer(_ now: Date) -> some View {
        let headline = run.headline(now: now)
        VStack(alignment: .leading, spacing: 14) {
            if run.isCanceled {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Canceled").font(.system(.largeTitle, weight: .semibold))
                    Text("\(line.isL ? "CTA" : "Metra") has canceled this train.").font(.subheadline)
                }
            } else {
                let layout = typeSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .bottom, spacing: 12))
                layout {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(headline.label).font(.subheadline)
                        Text(headline.station?.shortName ?? "").font(.title2.weight(.semibold))
                        StatusPill(status: run.status, ink: ink, color: line.color).padding(.top, 2)
                    }
                    if !typeSize.isAccessibilitySize { Spacer(minLength: 0) }
                    FigureText(headline.figure, size: headline.figure.unit == "min" ? 76 : 54)
                        .layoutPriority(1)
                        // Down to the pill's edge, not the space under the digits
                        .padding(.bottom, -8)
                }
                journey(now)
            }
        }
    }

    private func journey(_ now: Date) -> some View {
        VStack(spacing: 6) {
            RunBar(
                fraction: run.journey.fraction(now: now), color: ink.color, track: ink.faint, dot: ink.color,
                ground: Color(line.color), height: 6
            )
            HStack(alignment: .firstTextBaseline) {
                Text(ChicagoTime.clock(run.origin.timing.expected)).fontWeight(.semibold)
                Spacer()
                Text(Wait.duration(minutes: run.journey.minutes))
                Spacer()
                if let replaced = run.terminus.timing.replacedTime { Text(ChicagoTime.clock(replaced)).strikethrough() }
                Ticking(ChicagoTime.clock(run.terminus.timing.expected)).fontWeight(.semibold)
            }
            .font(.footnote)
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.6)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            "Leaves \(run.origin.station.shortName) \(ChicagoTime.clock(run.origin.timing.expected)), "
                + "gets to \(run.terminus.station.shortName) \(ChicagoTime.clock(run.terminus.timing.expected))"
        )
    }
}

/// How it's running, in its color on the ink, which shows on every line
private struct StatusPill: View {
    let status: RunningStatus
    let ink: LineColor.Ink
    let color: LineColor

    var body: some View {
        HStack(spacing: 5) {
            if status == .live { LiveDot(color: status.tone.color(onPill: ink)) }
            Text(status.label)
        }
        .font(.footnote.weight(.semibold))
        .foregroundStyle(status == .live ? (ink == .black ? .white : .black) : status.tone.color(onPill: ink))
        .padding(.horizontal, 10)
        .padding(.vertical, 5)
        .background(ink.color, in: .capsule)
    }
}

/// Follows the train on the Lock Screen
private struct TrackButton: View {
    let run: TrainRun
    let tracker: any TrainTracker
    @State private var isWorking = false
    @State private var failed = false

    private var isTracked: Bool { tracker.tracked == run.id }
    private var ink: LineColor.Ink { run.line.color.ink }

    var body: some View {
        Button {
            Task {
                isWorking = true
                defer { isWorking = false }
                do {
                    if isTracked { await tracker.stop() } else { try await tracker.track(run) }
                } catch {
                    failed = true
                }
            }
        } label: {
            Label(isTracked ? "Stop tracking" : "Track on Lock Screen", systemImage: isTracked ? "stop.fill" : "dot.radiowaves.left.and.right")
                .font(.callout.weight(.semibold))
                .foregroundStyle(isTracked ? ink.color : ink == .black ? .white : .black)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(isTracked ? ink.faint : ink.color, in: .capsule)
        }
        .buttonStyle(.pressable)
        .disabled(isWorking)
        .sensoryFeedback(.success, trigger: isTracked)
        .alert("Couldn’t track this train", isPresented: $failed) {} message: {
            Text("Check that Live Activities are on for Chicago Rail in Settings.")
        }
    }
}
