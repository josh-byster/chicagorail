import ChicagoRailKit
import SwiftUI

/// An L station's trains, like the signs on its platforms: a sign for each line, with where it goes and how long
/// until its next few trains. A green dot marks a wait counted from where the train really is.
struct CountdownBoard: View {
    /// In order, a line's together
    let countdowns: [Countdown]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(signs, id: \.line.id) { Sign(line: $0.line, countdowns: $0.rows) }
            if countdowns.contains(where: { !$0.isLive }) {
                HStack(spacing: 6) {
                    if countdowns.contains(where: \.isLive) {
                        LiveDot()
                        Text("Live. The others are scheduled.")
                    } else {
                        Text("Scheduled times. No live trains here right now.")
                    }
                }
                .font(.footnote)
                .foregroundStyle(Palette.quiet)
                .accessibilityElement(children: .combine)
            }
        }
    }

    private var signs: [(line: Line, rows: [Countdown])] {
        var signs: [(line: Line, rows: [Countdown])] = []
        for countdown in countdowns {
            if signs.last?.line.id == countdown.line.id {
                signs[signs.count - 1].rows.append(countdown)
            } else {
                signs.append((countdown.line, [countdown]))
            }
        }
        return signs
    }
}

private struct Sign: View {
    let line: Line
    let countdowns: [Countdown]
    @ScaledMetric(relativeTo: .footnote) private var side = 66.0

    var body: some View {
        HStack(spacing: 0) {
            Text(line.badge)
                .font(.footnote.weight(.bold))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .foregroundStyle(line.color.ink.color)
                .padding(.horizontal, 6)
                .frame(width: min(side, 100))
                .frame(maxHeight: .infinity)
                .background(Color(line.color))
                .accessibilityHidden(true)
            VStack(spacing: 0) {
                ForEach(countdowns) { countdown in
                    row(countdown)
                    if countdown.id != countdowns.last?.id {
                        Rectangle().fill(Palette.raised).frame(height: 1).padding(.leading, 14)
                    }
                }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .background(Palette.card)
        .clipShape(.rect(cornerRadius: 20))
    }

    private func row(_ countdown: Countdown) -> some View {
        NavigationLink(value: Screen.train(countdown.next.run)) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(countdown.destination).font(.callout.weight(.semibold)).lineLimit(2)
                    if let then = countdown.thenText {
                        Ticking(then).font(.footnote).foregroundStyle(Palette.quiet)
                    }
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 4)
                if countdown.isLive { LiveDot() }
                FigureText(Figure(countdown.wait), size: 32).layoutPriority(1)
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 66)
        }
        .buttonStyle(.pressable)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(countdown.spoken)
        .accessibilityAddTraits(.isButton)
    }
}
