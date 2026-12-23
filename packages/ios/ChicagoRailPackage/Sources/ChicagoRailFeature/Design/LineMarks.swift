import ChicagoRailKit
import SwiftUI

/// A thin bar of its line's color, at the leading edge of what's about a train
struct LineBar: View {
    let line: Line

    var body: some View {
        Capsule().fill(Color(line.color)).frame(width: 4).accessibilityHidden(true)
    }
}

/// The lines at a station, each by name on its color
struct LinePills: View {
    let lineIDs: [String]
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        Wrapped(spacing: 4) {
            ForEach(lineIDs.compactMap(Line.bundled(_:))) { line in
                Text(line.badge)
                    .font(.caption2.weight(.semibold))
                    .lineLimit(1)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2.5)
                    .foregroundStyle(line.color.onGround(scheme).ink.color)
                    .background(Color(line.color), in: .capsule)
                    .accessibilityLabel(line.name)
            }
        }
    }
}

/// Side by side, onto another row when one is full
private struct Wrapped: Layout {
    let spacing: Double

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let places = places(subviews, within: proposal.width ?? .infinity)
        return CGSize(width: places.map(\.maxX).max() ?? 0, height: places.map(\.maxY).max() ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (subview, place) in zip(subviews, places(subviews, within: bounds.width)) {
            subview.place(at: CGPoint(x: bounds.minX + place.minX, y: bounds.minY + place.minY), proposal: .unspecified)
        }
    }

    private func places(_ subviews: Subviews, within width: CGFloat) -> [CGRect] {
        var places: [CGRect] = []
        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            var origin = CGPoint(x: 0, y: 0)
            if let last = places.last {
                let fits = last.maxX + spacing + size.width <= width + 0.5
                origin = fits ? CGPoint(x: last.maxX + spacing, y: last.minY) : CGPoint(x: 0, y: last.maxY + spacing)
            }
            places.append(CGRect(origin: origin, size: size))
        }
        return places
    }
}

/// The front of a train on a small tile of its line's color: where the train is, on a line
struct TrainTile: View {
    let line: Line
    var size = 28.0
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.28)
            .fill(Color(line.color))
            .frame(width: size, height: size)
            .overlay {
                Image(systemName: "tram.fill")
                    .font(.system(size: size * 0.5, weight: .medium))
                    .foregroundStyle(line.color.onGround(scheme).ink.color)
            }
            .accessibilityHidden(true)
    }
}

/// How far along its run a train is, with a dot where it is now
struct RunBar: View {
    let fraction: Double
    let color: Color
    var track = Palette.raised
    var dot = Palette.ink
    /// Around the dot, so it stands off the bar
    var ground = Palette.panel
    var height = 4.0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { proxy in
            let dotSize = height * 2.5
            let at = dotSize / 2 + (proxy.size.width - dotSize) * fraction
            ZStack(alignment: .leading) {
                Capsule().fill(track).frame(height: height)
                Capsule().fill(color).frame(width: at, height: height)
                Circle().fill(ground)
                    .frame(width: dotSize + 4, height: dotSize + 4)
                    .overlay { Circle().fill(dot).padding(2) }
                    .offset(x: at - dotSize / 2 - 2)
            }
            .frame(maxHeight: .infinity)
            .animation(reduceMotion ? nil : .linear(duration: 1), value: fraction)
        }
        .frame(height: height * 2.5 + 4)
        .accessibilityHidden(true)
    }
}

/// Choosing one line, or all of them
struct LineFilter: View {
    let lines: [Line]
    @Binding var selection: String?

    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                chip(nil, "All lines")
                ForEach(lines) { chip($0, $0.badge) }
            }
        }
        .scrollIndicators(.hidden)
        .scrollClipDisabled()
        .sensoryFeedback(.selection, trigger: selection)
    }

    private func chip(_ line: Line?, _ name: String) -> some View {
        let isOn = selection == line?.id
        return Button {
            withAnimation(.snappy) { selection = line?.id }
        } label: {
            HStack(spacing: 7) {
                if let line { Capsule().fill(Color(line.color)).frame(width: 4, height: 12) }
                Text(name)
            }
            .chip(isOn: isOn)
        }
        .buttonStyle(.pressable)
        .accessibilityLabel(line?.name ?? "All lines")
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}
