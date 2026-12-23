import ChicagoRailKit
import SwiftUI

/// An L station's trains, a card for each line like the signs on its platforms, headed by its name, with where it goes and how long until
/// its next few trains. A green dot marks a wait counted from where the train really is.
struct CountdownBoard: View {
    /// In order, a line's together
    let countdowns: [Countdown]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(Array(signs.enumerated()), id: \.element.line.id) { index, sign in
                Sign(line: sign.line, countdowns: sign.rows).arriving(index)
            }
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

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 10) {
                LineBar(line: line)
                Text(line.name).font(.subheadline.weight(.semibold)).accessibilityAddTraits(.isHeader)
            }
            // The bar is as tall as the name
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 10)
            .padding(.top, 14)
            .padding(.bottom, 4)
            ForEach(countdowns) { row($0) }
        }
        .padding(.horizontal, 6)
        .padding(.bottom, 6)
        .background(Palette.card, in: .rect(cornerRadius: 20))
    }

    private func row(_ countdown: Countdown) -> some View {
        NavigationLink(value: Screen.train(countdown.next.run)) {
            Sides {
                VStack(alignment: .leading, spacing: 1) {
                    Text(countdown.destination).font(.callout.weight(.semibold)).lineLimit(2)
                    if let then = countdown.thenText {
                        Ticking(then).font(.footnote).foregroundStyle(Palette.quiet)
                    }
                }
                .multilineTextAlignment(.leading)
            } trailing: {
                HStack(spacing: 8) {
                    if countdown.isLive { LiveDot() }
                    FigureText(Figure(countdown.wait), size: 32)
                }
            }
            .frame(minHeight: 60)
            .padding(.horizontal, 10)
        }
        .buttonStyle(RowStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(countdown.spoken)
        .accessibilityAddTraits(.isButton)
    }
}

/// A row in a card, lit on its own while it's pressed
private struct RowStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(.rect)
            .background(Palette.raised.opacity(configuration.isPressed ? 0.6 : 0), in: .rect(cornerRadius: 14))
            .animation(.snappy(duration: 0.2), value: configuration.isPressed)
    }
}
