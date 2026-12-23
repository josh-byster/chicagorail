import ChicagoRailKit
import SwiftUI

/// Where a train is going, and the one thing to know about it now
struct TrainSlab: View {
    let run: TrainRun
    @Environment(Rail.self) private var rail
    @Environment(\.dynamicTypeSize) private var typeSize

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
            if rail.follower.isAvailable, !run.isOver, !run.isCanceled { FollowButton(run: run) }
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

/// Puts the train on the Lock Screen and in the Dynamic Island
private struct FollowButton: View {
    let run: TrainRun
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator
    @State private var isWorking = false
    @State private var failed = false

    private var isFollowing: Bool { rail.follower.isFollowing(run.id) }
    private var ink: LineColor.Ink { run.line.color.ink }

    var body: some View {
        Button {
            Task {
                isWorking = true
                defer { isWorking = false }
                let from = run.stops.firstIndex { $0.station.id == navigator.ride.from }
                let to = run.stops.dropFirst((from ?? 0) + 1).first { $0.station.id == navigator.ride.to }
                do {
                    try await rail.follower.toggle(run, boarding: from.map { run.stops[$0] }, exiting: to)
                } catch {
                    failed = true
                }
            }
        } label: {
            Label(isFollowing ? "Stop following" : "Follow on Lock Screen", systemImage: isFollowing ? "bell.slash.fill" : "bell.fill")
                .font(.callout.weight(.semibold))
                .foregroundStyle(isFollowing ? ink.color : ink == .black ? .white : .black)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(isFollowing ? ink.faint : ink.color, in: .capsule)
        }
        .buttonStyle(.pressable)
        .disabled(isWorking)
        .sensoryFeedback(.success, trigger: isFollowing)
        .alert("Couldn’t follow this train", isPresented: $failed) {} message: {
            Text("Check that Live Activities are on for Chicago Rail in Settings.")
        }
    }
}
