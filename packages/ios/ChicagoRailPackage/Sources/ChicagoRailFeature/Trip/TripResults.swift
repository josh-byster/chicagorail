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
        let next = answer.next(now: now, lineID: lineID)
        let split = next.flatMap { all.firstIndex(of: $0) } ?? all.count
        let later = Array(all.dropFirst(split + 1))
        let gone = isToday ? underway.answer?.underway(now: now) ?? [] : []
        // Of the whole trip, whichever line is picked
        let namesLine = (answer.upcoming(now: now) + gone).areOfSeveralLines
        let left = gone.filter { lineID == nil || $0.line.id == lineID }

        if !left.isEmpty || !answer.alerts.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                if !left.isEmpty { Underway(trips: left, now: now, namesLine: namesLine, isOpen: $showsUnderway) }
                AlertsLine(answer.alerts)
            }
            // The lines are as tall as a finger, which is space enough around them
            .padding(.vertical, -8)
        }
        if all.isEmpty { noTrains }
        // Canceled ones ahead of the one to catch, so it's clear why it's the next
        ForEach(all.prefix(split)) { row($0, isToday ? now : nil, namesLine) }
        if let next {
            VStack(alignment: .leading, spacing: 4) {
                if isToday { SectionTitle(title: "Next train") }
                NextTrip(trip: next, now: isToday ? now : nil, namesLine: namesLine)
            }
            .arriving()
        }
        if !later.isEmpty {
            LazyVStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    Text(isToday ? "Later today" : "More trains").font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
                    Spacer()
                    // The L's list is only its next trains
                    if let last = later.last(where: { $0.trouble == nil }), !from.isLStation {
                        Text("Last train \(ChicagoTime.clock(last.departure.expected))").font(.footnote).foregroundStyle(Palette.quiet)
                    }
                }
                .padding(.vertical, 8)
                ForEach(Array(later.enumerated()), id: \.element.id) { index, trip in
                    let before = index > 0 ? later[index - 1] : next
                    if DayBreak.isBetween(before?.departure.expected, and: trip.departure.expected) { DayBreak() }
                    row(trip, isToday ? now : nil, namesLine).arriving(index + 1)
                }
            }
        }
    }

    private func row(_ trip: Trip, _ now: Date?, _ namesLine: Bool) -> some View {
        TripRow(
            trip: trip, now: now, namesLine: namesLine,
            origin: search.answer?.origin.shortName ?? "", destination: search.answer?.destination.shortName ?? ""
        )
    }

    private var noTrains: some View {
        Notice(
            symbol: "tram", title: isToday ? "No more direct trains today" : "No direct trains",
            message: "You may need to change trains downtown, or try another day."
        )
    }
}

/// The one to catch: a row like the later ones, larger
private struct NextTrip: View {
    let trip: Trip
    /// Nil on another day, when there's nothing to count down to
    let now: Date?
    let namesLine: Bool

    var body: some View {
        NavigationLink(value: Screen.train(trip.run)) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 14) {
                    LineBar(line: trip.line)
                    Sides {
                        VStack(alignment: .leading, spacing: 3) {
                            TripTimes(trip: trip).font(.title3.weight(.semibold))
                            TrainDetails(trip.train.label(on: trip.line), status: trip.status)
                        }
                    } trailing: {
                        if let wait = now.map(trip.departure.wait(now:)) {
                            // The time itself is already beside it, so an hour or more is still a wait
                            if wait.minutes < 60 {
                                FigureText(Figure(wait.text), size: 30)
                            } else {
                                Ticking(wait.phrase).font(.headline).lineLimit(1)
                            }
                        }
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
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
        .accessibilityLabel((now == nil ? "" : "Next: ") + trip.spoken(now: now, namesLine: namesLine) + trip.alerts.map { ". \($0.title)" }.joined())
        .accessibilityAddTraits(.isButton)
    }
}

/// "5:29 → 5:35 PM", crossed out when it can't be taken
private struct TripTimes: View {
    let trip: Trip

    var body: some View {
        let ends = ChicagoTime.ends(trip.departure.expected, trip.arrival.expected)
        HStack(spacing: 7) {
            Ticking(ends.from).strikethrough(trip.trouble != nil)
            Image(systemName: "arrow.right").font(.footnote.weight(.medium)).foregroundStyle(Palette.quiet)
            Ticking(ends.to).strikethrough(trip.trouble != nil)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .foregroundStyle(trip.trouble == nil ? Palette.ink : Palette.quiet)
    }
}

/// A later train: when it leaves and gets in, and the ride. How long until it leaves only when that's within the hour.
private struct TripRow: View {
    let trip: Trip
    /// Nil on another day
    let now: Date?
    let namesLine: Bool
    let origin: String
    let destination: String

    var body: some View {
        NavigationLink(value: Screen.train(trip.run)) {
            HStack(spacing: 14) {
                LineBar(line: trip.line).opacity(trip.trouble == nil ? 1 : 0.4)
                Sides {
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 7) {
                            TripTimes(trip: trip).font(.callout.weight(.semibold))
                            if !trip.alerts.isEmpty {
                                Image(systemName: "exclamationmark.triangle").font(.footnote).foregroundStyle(Palette.warning)
                            }
                        }
                        TrainDetails(details, status: trip.status, news: missed)
                    }
                    .multilineTextAlignment(.leading)
                } trailing: {
                    if trip.trouble == nil, let wait = now.map(trip.departure.wait(now:)), wait.minutes < 60 {
                        Ticking(wait.phrase).font(.subheadline.weight(.semibold)).lineLimit(1)
                    }
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, 11)
        }
        .buttonStyle(.pressable)
        .contextMenu { ShareLink(item: RailLink.train(trip.run).url) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(trip.spoken(now: now, namesLine: namesLine))
        .accessibilityAddTraits(.isButton)
    }

    private var details: String {
        trip.title(namesLine: namesLine) + (trip.trouble == nil ? " · \(Wait.duration(minutes: trip.rideMinutes)) ride" : "")
    }

    private var missed: String? {
        switch trip.trouble {
        case .skipsOrigin: "Not stopping at \(origin)"
        case .skipsDestination: "Not stopping at \(destination)"
        case .canceled, nil: nil
        }
    }
}

/// The trains that have left: a quiet line that opens where it is
private struct Underway: View {
    let trips: [Trip]
    let now: Date
    let namesLine: Bool
    @Binding var isOpen: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            FoldButton(title: "\(trips.count) \(trips.count == 1 ? "train" : "trains") already on the way", isOpen: $isOpen)
            if isOpen {
                ForEach(trips) { UnderwayRow(trip: $0, now: now, namesLine: namesLine) }
            }
        }
    }
}

/// A train that has left the origin: how far along it is, and when it gets in
private struct UnderwayRow: View {
    let trip: Trip
    let now: Date
    let namesLine: Bool

    var body: some View {
        let wait = trip.arrival.wait(now: now)
        NavigationLink(value: Screen.train(trip.run)) {
            VStack(alignment: .leading, spacing: 6) {
                Sides {
                    HStack {
                        Text(trip.title(namesLine: namesLine)).fontWeight(.medium)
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
        .accessibilityLabel(trip.spokenUnderway(now: now, namesLine: namesLine))
        .accessibilityAddTraits(.isButton)
    }
}
