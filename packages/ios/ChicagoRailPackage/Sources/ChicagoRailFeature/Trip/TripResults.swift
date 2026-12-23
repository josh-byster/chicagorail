import ChicagoRailKit
import SwiftUI

/// The next train to catch, large; then the ones already on their way, and the rest of the day in rows that compare
struct TripResults: View {
    let from: String
    let to: String
    let day: ServiceDay
    @State private var search = Live<TripSearch>()
    @State private var underway = Live<TripSearch>()
    @State private var lineID: String?
    @State private var showsAll = false
    @Environment(Rail.self) private var rail

    /// Later trains are a fallback, so only a few are listed up front
    private static let laterShown = 6

    private var isToday: Bool { day == rail.today }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let answer = search.answer {
                if isToday { Freshness(answer: answer) }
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
        .keeping(search, day.rawValue) { [api = rail.api, from, to, day] in try await api.trips(from: from, to: to, day: day) }
        .task(id: isToday) {
            // On the L the next one matters more, and there are too many on the way
            guard isToday, !from.isLStation else { return }
            await underway.keep("", every: RailAPI.Refresh.times) { [api = rail.api, from, to] in
                try await api.tripsUnderway(from: from, to: to)
            }
        }
    }

    @ViewBuilder private func trips(_ answer: TripSearch, _ now: Date) -> some View {
        let all = answer.upcoming(now: now, lineID: lineID)
        let next = isToday ? answer.next(now: now, lineID: lineID) : nil
        let split = next.flatMap { all.firstIndex(of: $0) } ?? (isToday ? all.count : 0)
        let later = isToday ? Array(all.dropFirst(split + 1)) : all

        if all.isEmpty { noTrains }
        if isToday {
            // Canceled ones ahead of the one to catch, so it's clear why it's the next
            ForEach(all.prefix(split)) { row($0, now) }
        }
        if let next { NextTrip(trip: next, now: now) }
        onTheWay(now)
        if !later.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    Text(isToday ? "Later today" : "\(all.count) trains").font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
                    Spacer()
                    // The L's list is only its next trains
                    if let last = later.last, !from.isLStation {
                        Text("Last train \(ChicagoTime.clock(last.departure.expected))").font(.footnote).foregroundStyle(Palette.quiet)
                    }
                }
                .padding(.vertical, 8)
                let shown = showsAll ? later : Array(later.prefix(Self.laterShown))
                ForEach(Array(shown.enumerated()), id: \.element.id) { index, trip in
                    let before = index > 0 ? shown[index - 1] : next
                    if DayBreak.isBetween(before?.departure.expected, and: trip.departure.expected) { DayBreak() }
                    row(trip, isToday ? now : nil)
                }
                if later.count > shown.count {
                    Button { withAnimation(.snappy) { showsAll = true } } label: {
                        Text("Show all \(later.count)").font(.subheadline.weight(.medium)).frame(maxWidth: .infinity).card(14)
                    }
                    .buttonStyle(.pressable)
                    .padding(.top, 8)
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

    @ViewBuilder private func onTheWay(_ now: Date) -> some View {
        let trips = isToday ? (underway.answer?.underway(now: now) ?? []).filter { lineID == nil || $0.line.id == lineID } : []
        if !trips.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                Text("Already on the way").font(.footnote.weight(.medium)).foregroundStyle(Palette.quiet).accessibilityAddTraits(.isHeader)
                ForEach(trips.prefix(3)) { UnderwayRow(trip: $0, now: now) }
            }
        }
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
                    VStack(alignment: .leading, spacing: 3) {
                        Text(trip.title).font(.title3.weight(.semibold))
                        HStack(spacing: 6) {
                            if !trip.line.isL { Text(trip.line.badge).foregroundStyle(Palette.quiet) }
                            StatusText(status: trip.departure.status)
                        }
                        .font(.footnote)
                    }
                    Spacer(minLength: 4)
                    FigureText(trip.departure.figure(now: now), size: 48).layoutPriority(1)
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
            HStack(spacing: 0) {
                Circle().frame(width: 8, height: 8)
                Rectangle().frame(height: 2)
                Circle().frame(width: 8, height: 8)
            }
            .foregroundStyle(Color(trip.line.color))
        }
        .padding(.bottom, 8)
    }
}

/// A later train: when it leaves and gets in, the ride, and how it's running
private struct TripRow: View {
    let trip: Trip
    /// Nil on another day
    let now: Date?
    let origin: String
    let destination: String

    var body: some View {
        NavigationLink(value: Screen.train(trip.run)) {
            HStack(spacing: 14) {
                LineBar(line: trip.line).opacity(trip.trouble == nil ? 1 : 0.4)
                VStack(alignment: .leading, spacing: 2) {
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
                    .foregroundStyle(trip.trouble == nil ? Palette.ink : Palette.quiet)
                    HStack(spacing: 6) {
                        Text(trip.train.number.map { "\(trip.line.badge) \($0)" } ?? trip.line.name).foregroundStyle(Palette.quiet)
                        news
                    }
                    .font(.footnote)
                }
                Spacer(minLength: 4)
                if trip.trouble == nil {
                    VStack(alignment: .trailing, spacing: 2) {
                        if let now {
                            Ticking(trip.departure.wait(now: now).phrase).font(.subheadline.weight(.semibold))
                        }
                        Text("\(Wait.duration(minutes: trip.rideMinutes)) ride").font(.footnote).foregroundStyle(Palette.quiet)
                    }
                    .lineLimit(1)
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

    @ViewBuilder private var news: some View {
        switch trip.trouble {
        case .skipsOrigin: Text("Not stopping at \(origin)").fontWeight(.medium).foregroundStyle(Palette.bad)
        case .skipsDestination: Text("Not stopping at \(destination)").fontWeight(.medium).foregroundStyle(Palette.bad)
        case .canceled: StatusText(status: .canceled)
        case nil: if trip.status.isLive { StatusText(status: trip.status) }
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
                HStack {
                    Text(trip.title).fontWeight(.medium)
                    if trip.arrival.status.isNews { StatusText(status: trip.arrival.status) }
                    Spacer(minLength: 4)
                    Ticking(wait.isNow ? "Arriving now" : "Arrives \(wait.phrase)").fontWeight(.medium)
                }
                RunBar(fraction: trip.journey.fraction(now: now), color: Color(trip.line.color))
                HStack {
                    Text("Left \(ChicagoTime.clock(trip.departure.expected))")
                    Spacer()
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
