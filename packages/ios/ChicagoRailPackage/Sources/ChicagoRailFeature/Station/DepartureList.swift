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
                DepartureRow(departure: departure, now: now, isNext: departure.id == next)
            }
        }
        .animation(.snappy, value: departures.map(\.id))
    }
}

private struct DepartureRow: View {
    let departure: Departure
    let now: Date?
    let isNext: Bool

    private var timing: Timing { departure.timing }

    var body: some View {
        NavigationLink(value: Screen.train(departure.run)) {
            HStack(spacing: 12) {
                LineTile(line: departure.line).opacity(timing.isOff ? 0.5 : 1)
                VStack(alignment: .leading, spacing: 2) {
                    title
                    details.font(.footnote)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 4)
                figure
            }
            .padding(.horizontal, isNext ? 14 : 0)
            .frame(minHeight: isNext ? 92 : 64)
            .background(isNext ? Palette.card : .clear, in: .rect(cornerRadius: 20))
        }
        .buttonStyle(.pressable)
        .contextMenu { ShareLink(item: RailLink.train(departure.run).url) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel((isNext ? "Next: " : "") + departure.spoken(now: now))
        .accessibilityAddTraits(.isButton)
    }

    private var title: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(departure.train.headsign)
                .font(isNext ? .title3.weight(.semibold) : .callout.weight(.semibold))
                .foregroundStyle(timing.isOff ? Palette.quiet : Palette.ink)
                .lineLimit(2)
            if let number = departure.train.number {
                Text(number).font(.footnote).foregroundStyle(Palette.quiet).lineLimit(1)
            }
            if !departure.alerts.isEmpty {
                Image(systemName: "exclamationmark.triangle").font(.footnote).foregroundStyle(Palette.warning)
            }
        }
    }

    @ViewBuilder private var details: some View {
        if timing.isOff {
            StatusText(status: timing.status)
        } else {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) { detailParts }
                VStack(alignment: .leading, spacing: 1) { detailParts }
            }
        }
    }

    @ViewBuilder private var detailParts: some View {
        if let now {
            if timing.wait(now: now).minutes < 60 {
                TimeText(timing: timing)
            } else {
                Ticking(timing.wait(now: now).phrase).foregroundStyle(Palette.quiet).lineLimit(1)
            }
        }
        if timing.status.isNews || timing.status == .onTime { StatusText(status: timing.status) }
    }

    @ViewBuilder private var figure: some View {
        if timing.isOff {
            Text(ChicagoTime.clock(timing.scheduled)).strikethrough().font(.callout.weight(.medium)).foregroundStyle(Palette.quiet)
        } else {
            FigureText(now.map(timing.figure(now:)) ?? Figure(ChicagoTime.clock(timing.expected)), size: isNext ? 48 : 24)
                .layoutPriority(1)
        }
    }
}
