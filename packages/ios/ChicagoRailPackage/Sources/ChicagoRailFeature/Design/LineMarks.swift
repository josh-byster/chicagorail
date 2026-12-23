import ChicagoRailKit
import SwiftUI

/// The front of a train on a tile of its line's color: a train that's out there
struct TrainTile: View {
    let line: Line
    var size = 40.0
    /// The colors the other way round, on a slab of the line's color
    var isInverted = false

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.28)
            .fill(isInverted ? line.color.ink.color : Color(line.color))
            .frame(width: size, height: size)
            .overlay {
                Image(systemName: "tram.fill")
                    .font(.system(size: size * 0.5, weight: .medium))
                    .foregroundStyle(isInverted ? Color(line.color) : line.color.ink.color)
            }
            .accessibilityHidden(true)
    }
}

/// A line's short name on its color: a train on a timetable
struct LineTile: View {
    let line: Line
    var size = 44.0

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.28)
            .fill(Color(line.color))
            .frame(width: size, height: size)
            .overlay {
                Text(line.badge)
                    .font(.system(size: 13, weight: .bold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .padding(.horizontal, 3)
                    .foregroundStyle(line.color.ink.color)
            }
            .accessibilityHidden(true)
    }
}

/// A station by its lines: a ring in their colors
struct StationRing: View {
    let lineIDs: [String]
    var size = 40.0

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.28)
            .fill(Palette.card)
            .frame(width: size, height: size)
            .overlay {
                ring.rotationEffect(.degrees(-90)).padding(size * 0.28)
            }
            .accessibilityHidden(true)
    }

    private var ring: some View {
        let colors = lineIDs.compactMap { Line.bundled($0).map { Color($0.color) } }
        let gap = colors.count > 1 ? 0.015 : 0
        let share = 1 / Double(max(1, colors.count))
        return ZStack {
            ForEach(colors.indices, id: \.self) { index in
                Circle()
                    .trim(from: Double(index) * share + gap, to: Double(index + 1) * share - gap)
                    .stroke(colors[index], lineWidth: size * 0.1)
            }
            if colors.isEmpty { Circle().stroke(Palette.quiet, lineWidth: size * 0.1) }
        }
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
                if let line { Circle().fill(Color(line.color)).frame(width: 9, height: 9) }
                Text(name)
            }
            .chip(isOn: isOn)
        }
        .buttonStyle(.pressable)
        .accessibilityLabel(line?.name ?? "All lines")
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}
