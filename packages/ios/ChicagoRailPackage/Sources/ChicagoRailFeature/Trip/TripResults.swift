import ChicagoRailKit
import SwiftUI

/// The ones that have left folded into a line; the next train to catch, large; then the rest of the day in rows that
/// compare
struct TripResults: View {
    let from: String
    let to: String
    @Binding var day: ServiceDay
    @State private var search = Live<TripSearch>()
    @State private var underway = Live<TripSearch>()
    @State private var lineID: String?
    /// Kept here, so it's still open on coming back from one of them
    @State private var showsUnderway = false
    /// It has been long enough: the trains that have left can still come later
    @State private var hasWaited = false
    @Environment(Rail.self) private var rail

    private var isToday: Bool { day == rail.today }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                DayMenu(day: $day)
                Spacer()
                if isToday { Freshness(answer: search.answer) }
            }
            if let answer = search.answer, isUnderwayKnown {
                if answer.lines.count > 1 { LineFilter(lines: answer.lines, selection: $lineID) }
                AlertsCard(answer.alerts)
                Clocked { now in
                    VStack(alignment: .leading, spacing: 14) { trips(answer, now) }
                }
            } else if let error = search.error {
                Notice(error) { search.retry() }
            } else {
                LoadingRows()
            }
        }
        .keeping(search, day.rawValue) { [from, to, day] api in try await api.trips(from: from, to: to, day: day) }
        .task {
            try? await Task.sleep(for: .seconds(1))
            hasWaited = true
        }
        .task(id: isToday) {
            // On the L the next one matters more, and there are too many on the way
            guard isToday, !from.isLStation else { return }
            await underway.keep("", every: RailAPI.Refresh.times, from: rail.api) { [from, to] api in
                try await api.tripsUnderway(from: from, to: to)
            }
        }
    }

    /// They go above the rest, which would jump down if it were there first
    private var isUnderwayKnown: Bool {
        !isToday || from.isLStation || hasWaited || underway.answer != nil || underway.failures > 0
    }

    @ViewBuilder private func trips(_ answer: TripSearch, _ now: Date) -> some View {
        let all = answer.upcoming(now: now, lineID: lineID)
        let next = isToday ? answer.next(now: now, lineID: lineID) : nil
        let split = next.flatMap { all.firstIndex(of: $0) } ?? (isToday ? all.count : 0)
        let later = isToday ? Array(all.dropFirst(split + 1)) : all
        let left = isToday ? (underway.answer?.underway(now: now) ?? []).filter { lineID == nil || $0.line.id == lineID } : []

        if !left.isEmpty { Underway(trips: left, now: now, isOpen: $showsUnderway) }
        if all.isEmpty { noTrains }
        if isToday {
            // Canceled ones ahead of the one to catch, so it's clear why it's the next
            ForEach(all.prefix(split)) { row($0, now) }
        }
        if let next {
            VStack(alignment: .leading, spacing: 4) {
                SectionTitle(title: "Next train")
                NextTrip(trip: next, now: now)
            }
            .arriving()
        }
        if !later.isEmpty {
            LazyVStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    Text(isToday ? "Later today" : "More trains").font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
                    Spacer()
                    // The L's list is only its next trains
                    if let last = later.last, !from.isLStation {
                        Text("Last train \(ChicagoTime.clock(last.departure.expected))").font(.footnote).foregroundStyle(Palette.quiet)
                    }
                }
                .padding(.vertical, 8)
                ForEach(Array(later.enumerated()), id: \.element.id) { index, trip in
                    let before = index > 0 ? later[index - 1] : next
                    if DayBreak.isBetween(before?.departure.expected, and: trip.departure.expected) { DayBreak() }
                    row(trip, isToday ? now : nil).arriving(index + 1)
                }
            }
        }
    }

    private func row(_ trip: Trip, _ now: Date?) -> some View {
        TripRow(trip: trip, now: now, origin: search.answer?.origin.shortName ?? "", destination: search.answer?.destination.shortName ?? "")
    }

    private var noTrains: some View {
        Notice(
            symbol: "tram", title: isToday ? "No more direct trains today" : "No direct trains",
            message: "You may need to change trains downtown, or try another day."
        )
    }
}

/// The one to catch: how long there is to get to it, then when it leaves and gets in
private struct NextTrip: View {
    let trip: Trip
    let now: Date
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        NavigationLink(value: Screen.train(trip.run)) {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 14) {
                    LineBar(line: trip.line)
                    Sides {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(trip.title).font(.title3.weight(.semibold))
                            HStack(spacing: 6) {
                                if !trip.line.isL { Text(trip.line.badge).foregroundStyle(Palette.quiet) }
                                StatusText(status: trip.departure.status)
                            }
                            .font(.footnote)
                        }
                    } trailing: {
                        FigureText(trip.departure.figure(now: now), size: 48)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                if typeSize.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: 10) {
                        end("Departs", trip.departure, .leading)
                        end("Arrives", trip.arrival, .leading)
                    }
                } else {
                    HStack(alignment: .bottom, spacing: 12) {
                        end("Departs", trip.departure, .leading)
                        ride
                        end("Arrives", trip.arrival, .trailing)
                    }
                }
                ForEach(trip.alerts) { alert in
                    Label(alert.title, systemImage: "exclamationmark.triangle").font(.footnote.weight(.medium)).foregroundStyle(Palette.warning)
                }
            }
            .multilineTextAlignment(.leading)
            .card()
        }
        .buttonStyle(.pressable)
        .contextMenu { ShareLink(item: RailLink.train(trip.run).url) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Next: " + trip.spoken(now: now) + trip.alerts.map { ". \($0.title)" }.joined())
        .accessibilityAddTraits(.isButton)
    }

    private func end(_ label: String, _ timing: Timing, _ alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: 2) {
            HStack(spacing: 5) {
                Text(label)
                if let replaced = timing.replacedTime { Text(ChicagoTime.clock(replaced)).strikethrough() }
            }
            .font(.footnote)
            .foregroundStyle(Palette.quiet)
            Ticking(ChicagoTime.clock(timing.expected)).font(.title3.weight(.semibold))
        }
        .lineLimit(1)
        .layoutPriority(1)
    }

    private var ride: some View {
        VStack(spacing: 5) {
            Text(Wait.duration(minutes: trip.rideMinutes)).font(.footnote).foregroundStyle(Palette.quiet).lineLimit(1).minimumScaleFactor(0.7)
            Capsule().fill(Color(trip.line.color)).frame(height: 4)
        }
        .padding(.bottom, 9)
    }
}

/// A later train: when it leaves and gets in, the ride, and how it's running
private struct TripRow: View {
    let trip: Trip
    /// Nil on another day
    let now: Date?
    let origin: String
    let destination: String
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        NavigationLink(value: Screen.train(trip.run)) {
            HStack(spacing: 14) {
                LineBar(line: trip.line).opacity(trip.trouble == nil ? 1 : 0.4)
                Sides {
                    VStack(alignment: .leading, spacing: 3) {
                        times
                        HStack(spacing: 6) {
                            Text([trip.line.badge, trip.train.number].compactMap(\.self).joined(separator: " ")).foregroundStyle(Palette.quiet)
                            news
                        }
                        .font(.footnote)
                    }
                } trailing: {
                    if trip.trouble == nil {
                        VStack(alignment: .farSide(typeSize), spacing: 3) {
                            if let now {
                                Ticking(trip.departure.wait(now: now).phrase).font(.subheadline.weight(.semibold))
                            }
                            Text("\(Wait.duration(minutes: trip.rideMinutes)) ride").font(.footnote).foregroundStyle(Palette.quiet)
                        }
                        .lineLimit(1)
                    }
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, 11)
        }
        .buttonStyle(.pressable)
        .contextMenu { ShareLink(item: RailLink.train(trip.run).url) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(trip.spoken(now: now))
        .accessibilityAddTraits(.isButton)
    }

    private var times: some View {
        HStack(spacing: 7) {
            Text(ChicagoTime.clock(trip.departure.expected)).strikethrough(trip.trouble != nil)
            Image(systemName: "arrow.right").imageScale(.small).foregroundStyle(Palette.quiet)
            Text(ChicagoTime.clock(trip.arrival.expected)).strikethrough(trip.trouble != nil)
            if !trip.alerts.isEmpty {
                Image(systemName: "exclamationmark.triangle").font(.footnote).foregroundStyle(Palette.warning)
            }
        }
        .font(.callout.weight(.semibold))
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .foregroundStyle(trip.trouble == nil ? Palette.ink : Palette.quiet)
    }

    @ViewBuilder private var news: some View {
        switch trip.trouble {
        case .skipsOrigin: Text("Not stopping at \(origin)").fontWeight(.medium).foregroundStyle(Palette.bad)
        case .skipsDestination: Text("Not stopping at \(destination)").fontWeight(.medium).foregroundStyle(Palette.bad)
        case .canceled: StatusText(status: .canceled)
        case nil: if trip.status.isLive { StatusText(status: trip.status) }
        }
    }
}

/// The trains that have left: a quiet line that opens where it is
private struct Underway: View {
    let trips: [Trip]
    let now: Date
    @Binding var isOpen: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(.snappy) { isOpen.toggle() }
            } label: {
                HStack(spacing: 6) {
                    Ticking("\(trips.count) \(trips.count == 1 ? "train" : "trains") already on the way")
                    Image(systemName: "chevron.down").imageScale(.small).rotationEffect(.degrees(isOpen ? 180 : 0))
                }
                .font(.subheadline)
                .foregroundStyle(Palette.quiet)
                .multilineTextAlignment(.leading)
                .frame(minHeight: 44)
            }
            .buttonStyle(.pressable)
            .accessibilityValue(isOpen ? "Expanded" : "Collapsed")
            if isOpen {
                ForEach(trips) { UnderwayRow(trip: $0, now: now) }
            }
        }
    }
}

/// A train that has left the origin: how far along it is, and when it gets in
private struct UnderwayRow: View {
    let trip: Trip
    let now: Date

    var body: some View {
        let wait = trip.arrival.wait(now: now)
        NavigationLink(value: Screen.train(trip.run)) {
            VStack(alignment: .leading, spacing: 6) {
                Sides {
                    HStack {
                        Text(trip.title).fontWeight(.medium)
                        if trip.arrival.status.isNews { StatusText(status: trip.arrival.status) }
                    }
                } trailing: {
                    Ticking(wait.isNow ? "Arriving now" : "Arrives \(wait.phrase)").fontWeight(.medium)
                }
                RunBar(fraction: trip.journey.fraction(now: now), color: Color(trip.line.color))
                Sides {
                    Text("Left \(ChicagoTime.clock(trip.departure.expected))")
                } trailing: {
                    TimeText(timing: trip.arrival)
                }
                .foregroundStyle(Palette.quiet)
            }
            .font(.footnote)
            .lineLimit(1)
            .padding(.vertical, 10)
        }
        .buttonStyle(.pressable)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(trip.title), on its way, arrives \(ChicagoTime.clock(trip.arrival.expected)), \(wait.spoken)")
        .accessibilityAddTraits(.isButton)
    }
}
