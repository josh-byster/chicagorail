import ChicagoRailKit
import SwiftUI

/// A thin bar of its line's color, at the leading edge of what's about a train
struct LineBar: View {
    let line: Line

    var body: some View {
        Capsule().fill(Color(line.color)).frame(width: 4).accessibilityHidden(true)
    }
}

/// The lines at a station: a small bar of each one's color, then their names
struct LineBars: View {
    let lineIDs: [String]

    var body: some View {
        let lines = lineIDs.compactMap(Line.bundled(_:))
        HStack(spacing: 8) {
            HStack(spacing: 3) {
                ForEach(lines) { Capsule().fill(Color($0.color)).frame(width: 16, height: 5) }
            }
            Text(lines.map(\.badge).joined(separator: ", ")).font(.footnote).foregroundStyle(Palette.quiet).lineLimit(2)
        }
        .accessibilityElement(children: .combine)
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
            // By whole points: it moves one every several seconds, and there's no use animating what can't be seen
            let at = (dotSize / 2 + (proxy.size.width - dotSize) * fraction).rounded()
            ZStack(alignment: .leading) {
                Capsule().fill(track).frame(height: height)
                Capsule().fill(color).frame(width: at, height: height)
                Circle().fill(ground)
                    .frame(width: dotSize + 4, height: dotSize + 4)
                    .overlay { Circle().fill(dot).padding(2) }
                    .offset(x: at - dotSize / 2 - 2)
            }
            .frame(maxHeight: .infinity)
            .animation(reduceMotion ? nil : .snappy, value: at)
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
