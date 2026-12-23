import ChicagoRailKit
import SwiftUI

/// Every stop on one line, with the train between the two it's between, moving with the clock
struct LineDiagram: View {
    let run: TrainRun
    @State private var isUnfolded = false
    @Environment(\.colorScheme) private var scheme

    /// Where the line runs, from the left
    private static let rail = 14.0
    private static let width = 9.0

    var body: some View {
        let color = Color(run.line.color.onGround(scheme))
        let first = isUnfolded ? 0 : run.foldedStops
        VStack(alignment: .leading, spacing: 0) {
            if first > 0 { unfold(first) }
            ForEach(Array(run.stops.enumerated()).dropFirst(first), id: \.element.id) { index, stop in
                StopRow(run: run, index: index, stop: stop)
                    .padding(.leading, Self.rail * 2 + 10)
                    // Room for the train between the stops either side of it
                    .padding(.bottom, index == run.position(now: .distantPast)?.previousIndex ? 26 : 0)
                    .overlay(alignment: .topLeading) {
                        StopDot(run: run, index: index)
                            .frame(width: 20, height: 20)
                            .anchorPreference(key: DotCenters.self, value: .center) { [index: $0] }
                            .padding(.leading, Self.rail - 10)
                            .padding(.top, StopRow.dotTop)
                    }
            }
        }
        .backgroundPreferenceValue(DotCenters.self) { dots in
            GeometryReader { proxy in
                Clocked { now in
                    track(dots.mapValues { proxy[$0].y }, color, now)
                }
            }
        }
        .overlayPreferenceValue(DotCenters.self) { dots in
            GeometryReader { proxy in
                Clocked { now in
                    if let y = trainY(dots.mapValues { proxy[$0].y }, now) {
                        TrainMarker(line: run.line, color: run.line.color.onGround(scheme))
                            .position(x: Self.rail, y: y)
                            .modifier(Glide(value: y))
                    }
                }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }

    /// The whole line, with what's behind the train quieter
    @ViewBuilder private func track(_ dots: [Int: Double], _ color: Color, _ now: Date) -> some View {
        if let top = dots.values.min(), let bottom = dots.values.max() {
            let isDone = run.phase(of: run.stops.count - 1) == .passed
            let passed = isDone ? bottom : trainY(dots, now) ?? top
            ZStack(alignment: .top) {
                Capsule().fill(color).opacity(run.isCanceled ? 0.3 : 1).frame(height: bottom - top)
                Rectangle().fill(Palette.panel).overlay { color.opacity(0.3) }.frame(height: passed - top)
            }
            .frame(width: Self.width)
            .offset(x: Self.rail - Self.width / 2, y: top)
            .modifier(Glide(value: passed))
        }
    }

    /// How far down the train is, between the dots on screen
    private func trainY(_ dots: [Int: Double], _ now: Date) -> Double? {
        guard let offset = run.position(now: now)?.stopOffset else { return nil }
        let below = Int(offset.rounded(.up))
        guard let to = dots[below] else { return nil }
        guard let from = dots[below - 1] else { return to }
        return from + (to - from) * (offset - Double(below - 1))
    }

    private func unfold(_ count: Int) -> some View {
        Button {
            withAnimation(.snappy) { isUnfolded = true }
        } label: {
            HStack(spacing: 6) {
                VStack(spacing: 4) {
                    ForEach(0..<3, id: \.self) { _ in Circle().frame(width: 5, height: 5) }
                }
                .foregroundStyle(Palette.raised)
                .frame(width: Self.rail * 2)
                Text("Show \(count) earlier stops").padding(.leading, 16)
                Image(systemName: "chevron.down").imageScale(.small)
            }
            .font(.subheadline.weight(.medium))
            .foregroundStyle(Palette.quiet)
            .frame(minHeight: 44)
        }
        .buttonStyle(.pressable)
    }
}

/// Where each stop's dot is, by the stop's index
private struct DotCenters: PreferenceKey {
    static let defaultValue: [Int: Anchor<CGPoint>] = [:]

    static func reduce(value: inout [Int: Anchor<CGPoint>], nextValue: () -> [Int: Anchor<CGPoint>]) {
        value.merge(nextValue()) { $1 }
    }
}

/// Between one tick of the clock and the next it keeps moving, at the speed it's going
private struct Glide: ViewModifier {
    let value: Double
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content.animation(reduceMotion ? nil : .linear(duration: 1), value: value)
    }
}

private struct TrainMarker: View {
    let line: Line
    let color: LineColor

    var body: some View {
        TrainTile(line: Line(id: line.id, name: line.name, badge: line.badge, color: color), size: 28)
            .padding(2.5)
            .background(Palette.panel, in: .rect(cornerRadius: 10))
    }
}

/// A ring for the ends and the next stop, a small dot for the rest
private struct StopDot: View {
    let run: TrainRun
    let index: Int

    var body: some View {
        let phase = run.phase(of: index)
        let isMain = index == 0 || index == run.stops.count - 1 || phase == .next
        let isQuiet = phase == .passed || run.isCanceled
        if run.stops[index].timing.status == .skipped {
            Color.clear
        } else if isMain {
            Circle().fill(Palette.panel).overlay { Circle().strokeBorder(isQuiet ? Palette.quiet : Palette.ink, lineWidth: 4) }
                .padding(1)
        } else {
            Circle().fill(isQuiet ? Palette.quiet : run.line.color.ink.color).frame(width: 5, height: 5)
        }
    }
}

private struct StopRow: View {
    let run: TrainRun
    let index: Int
    let stop: TrainStop
    @Environment(Navigator.self) private var navigator

    /// The dot sits by the name's first line
    static let dotTop = 13.0

    var body: some View {
        let phase = run.phase(of: index)
        let isNext = phase == .next
        let isEnd = index == 0 || index == run.stops.count - 1
        let isQuiet = phase == .passed || stop.timing.isOff || run.isCanceled
        Button {
            navigator.open(.station(stop.station.id))
        } label: {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(stop.station.shortName)
                        .font(.callout.weight(isNext || isEnd ? .semibold : .regular))
                        .foregroundStyle(isQuiet ? Palette.quiet : Palette.ink)
                    if stop.timing.status == .skipped { StatusText(status: .skipped).font(.footnote) }
                }
                Spacer(minLength: 0)
                TimeText(timing: stop.timing, isStacked: true)
                    .font(.subheadline.weight(isNext ? .bold : isQuiet ? .regular : .medium))
                    .foregroundStyle(isQuiet ? Palette.quiet : Palette.ink)
            }
            .multilineTextAlignment(.leading)
            .padding(.horizontal, 12)
            .padding(.vertical, 12)
            .background(isNext ? Palette.card : .clear, in: .rect(cornerRadius: 16))
        }
        .buttonStyle(.pressable)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(run.spoken(index))
        .accessibilityHint("Shows this station’s trains")
        .accessibilityAddTraits(.isButton)
    }
}
