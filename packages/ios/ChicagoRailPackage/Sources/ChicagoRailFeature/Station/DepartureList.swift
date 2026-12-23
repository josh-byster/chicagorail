import ChicagoRailKit
import SwiftUI

/// Metra's trains from a station, or any station's on another day. The next one to catch stands out.
struct DepartureList: View {
    let departures: [Departure]
    /// Nil on another day, when there's nothing to count down to
    let now: Date?

    var body: some View {
        let next = now == nil ? nil : departures.first { !$0.timing.isOff }?.id
        LazyVStack(spacing: 4) {
            ForEach(Array(departures.enumerated()), id: \.element.id) { index, departure in
                if DayBreak.isBetween(index > 0 ? departures[index - 1].timing.expected : nil, and: departure.timing.expected) {
                    DayBreak()
                }
                DepartureRow(departure: departure, now: now, isNext: departure.id == next).arriving(index)
            }
        }
        .animation(.snappy, value: departures.map(\.id))
    }
}

private struct DepartureRow: View {
    let departure: Departure
    let now: Date?
    let isNext: Bool

    @Environment(\.dynamicTypeSize) private var typeSize

    private var timing: Timing { departure.timing }

    var body: some View {
        NavigationLink(value: Screen.train(departure.run)) {
            HStack(spacing: 14) {
                LineBar(line: departure.line).opacity(timing.isOff ? 0.4 : 1)
                Sides {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(departure.train.headsign)
                            .font(isNext ? .title3.weight(.semibold) : .callout.weight(.semibold))
                            .foregroundStyle(timing.isOff ? Palette.quiet : Palette.ink)
                            .lineLimit(2)
                        details.font(.footnote)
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

    private var details: some View {
        // Side by side when they fit
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 6) { detailParts }
            VStack(alignment: .leading, spacing: 1) { detailParts }
        }
    }

    @ViewBuilder private var detailParts: some View {
        HStack(spacing: 5) {
            Text([departure.line.badge, departure.train.number].compactMap(\.self).joined(separator: " ")).lineLimit(1)
            if !departure.alerts.isEmpty {
                Image(systemName: "exclamationmark.triangle").foregroundStyle(Palette.warning)
            }
        }
        .foregroundStyle(Palette.quiet)
        if timing.status.isLive { StatusText(status: timing.status) }
    }

    /// How long until it leaves, over when; a time alone when it's far off or on another day
    @ViewBuilder private var when: some View {
        if timing.isOff {
            Text(ChicagoTime.clock(timing.scheduled)).strikethrough().font(.callout.weight(.medium)).foregroundStyle(Palette.quiet)
        } else {
            VStack(alignment: .farSide(typeSize), spacing: 1) {
                FigureText(now.map(timing.figure(now:)) ?? Figure(ChicagoTime.clock(timing.expected)), size: isNext ? 48 : 24)
                if let now {
                    if timing.wait(now: now).minutes < 60 {
                        TimeText(timing: timing).font(.footnote).foregroundStyle(Palette.quiet)
                    } else {
                        Ticking(timing.wait(now: now).phrase).font(.footnote).foregroundStyle(Palette.quiet).lineLimit(1)
                    }
                }
            }
        }
    }
}
