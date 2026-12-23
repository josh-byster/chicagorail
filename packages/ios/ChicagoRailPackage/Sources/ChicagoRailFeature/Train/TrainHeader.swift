import ChicagoRailKit
import SwiftUI

/// Where a train is going, and the one thing to know about it now
struct TrainHeader: View {
    let run: TrainRun
    @Environment(Rail.self) private var rail
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 2) {
                Text(run.goingTo).font(.title.weight(.semibold)).accessibilityAddTraits(.isHeader)
                Text(from).font(.subheadline).foregroundStyle(Palette.quiet)
            }
            Clocked { now in answer(now) }
            if rail.follower.isAvailable, !run.isOver, !run.isCanceled { FollowButton(run: run) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var from: String {
        let day = run.day == rail.today || run.isRunning ? "" : " · \(run.day.label(now: rail.now))"
        return "from \(run.origin.station.shortName)\(day)"
    }

    @ViewBuilder private func answer(_ now: Date) -> some View {
        let headline = run.headline(now: now)
        if run.isCanceled {
            VStack(alignment: .leading, spacing: 4) {
                Text("Canceled").font(.system(.largeTitle, weight: .semibold)).foregroundStyle(Palette.bad)
                Text("\(run.line.isL ? "CTA" : "Metra") has canceled this train.").font(.subheadline)
            }
        } else {
            VStack(alignment: .leading, spacing: 14) {
                let layout = typeSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                    : AnyLayout(HStackLayout(alignment: .lastTextBaseline, spacing: 12))
                layout {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(headline.label).font(.subheadline).foregroundStyle(Palette.quiet)
                        Text(headline.station?.shortName ?? "").font(.title2.weight(.semibold))
                        StatusText(status: run.status).font(.subheadline)
                    }
                    if !typeSize.isAccessibilitySize { Spacer(minLength: 0) }
                    FigureText(headline.figure, size: headline.figure.unit == "min" ? 72 : 52).layoutPriority(1)
                }
                journey(now)
            }
        }
    }

    private func journey(_ now: Date) -> some View {
        VStack(spacing: 6) {
            RunBar(fraction: run.journey.fraction(now: now), color: Color(run.line.color), height: 5)
            HStack(alignment: .firstTextBaseline) {
                Text(ChicagoTime.clock(run.origin.timing.expected)).fontWeight(.medium)
                Spacer()
                Text(Wait.duration(minutes: run.journey.minutes)).foregroundStyle(Palette.quiet)
                Spacer()
                TimeText(timing: run.terminus.timing).fontWeight(.medium)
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

/// Puts the train on the Lock Screen and in the Dynamic Island
private struct FollowButton: View {
    let run: TrainRun
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator
    @State private var isWorking = false
    @State private var failed = false

    private var isFollowing: Bool { rail.follower.isFollowing(run.id) }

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
            Label(isFollowing ? "Stop following" : "Follow on Lock Screen", systemImage: isFollowing ? "bell.slash" : "bell")
                .font(.callout.weight(.semibold))
                .foregroundStyle(isFollowing ? Palette.ink : Palette.panel)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(isFollowing ? Palette.card : Palette.ink, in: .capsule)
        }
        .buttonStyle(.pressable)
        .disabled(isWorking)
        .sensoryFeedback(.success, trigger: isFollowing)
        .alert("Couldn’t follow this train", isPresented: $failed) {} message: {
            Text("Check that Live Activities are on for Chicago Rail in Settings.")
        }
    }
}
