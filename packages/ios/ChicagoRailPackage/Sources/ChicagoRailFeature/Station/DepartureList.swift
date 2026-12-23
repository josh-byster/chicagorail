import ChicagoRailKit
import SwiftUI

/// Metra's trains from a station, or any station's on another day. The next one to catch stands out.
struct DepartureList: View {
    let departures: [Departure]
    /// Nil on another day, when there's nothing to count down to
    let now: Date?

    var body: some View {
        let namesLine = Set(departures.map(\.line.id)).count > 1
        let next = now == nil ? nil : departures.first { !$0.timing.isOff }?.id
        LazyVStack(spacing: 4) {
            ForEach(Array(departures.enumerated()), id: \.element.id) { index, departure in
                if DayBreak.isBetween(index > 0 ? departures[index - 1].timing.expected : nil, and: departure.timing.expected) {
                    DayBreak()
                }
                DepartureRow(departure: departure, now: now, isNext: departure.id == next, namesLine: namesLine).arriving(index)
            }
        }
        .animation(.snappy, value: departures.map(\.id))
    }
}

private struct DepartureRow: View {
    let departure: Departure
    let now: Date?
    let isNext: Bool
    let namesLine: Bool

    private var timing: Timing { departure.timing }

    var body: some View {
        NavigationLink(value: Screen.train(departure.run)) {
            HStack(spacing: 14) {
                LineBar(line: departure.line).opacity(timing.isOff ? 0.4 : 1)
                Sides {
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 7) {
                            Text(departure.train.headsign)
                                .font(isNext ? .title3.weight(.semibold) : .callout.weight(.semibold))
                                .foregroundStyle(timing.isOff ? Palette.quiet : Palette.ink)
                                .lineLimit(2)
                            if !departure.alerts.isEmpty {
                                Image(systemName: "exclamationmark.triangle").font(.footnote).foregroundStyle(Palette.warning)
                            }
                        }
                        TrainDetails(departure.details(now: now, namesLine: namesLine), status: timing.status)
                    }
                    .multilineTextAlignment(.leading)
                } trailing: {
                    when
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, isNext ? 16 : 11)
            .padding(.horizontal, isNext ? 16 : 0)
            .background(isNext ? Palette.card : .clear, in: .rect(cornerRadius: 20))
        }
        .buttonStyle(.pressable)
        .contextMenu { ShareLink(item: RailLink.train(departure.run).url) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel((isNext ? "Next: " : "") + departure.spoken(now: now))
        .accessibilityAddTraits(.isButton)
    }

    /// How long until it leaves; the time when that's far off or on another day
    @ViewBuilder private var when: some View {
        if timing.isOff {
            Text(ChicagoTime.clock(timing.scheduled)).strikethrough().font(.callout.weight(.medium)).foregroundStyle(Palette.quiet)
        } else {
            FigureText(now.map(timing.figure(now:)) ?? Figure(ChicagoTime.clock(timing.expected)), size: isNext ? 30 : 22)
        }
    }
}
