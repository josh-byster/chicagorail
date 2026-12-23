import ChicagoRailKit
import SwiftUI

/// What the rider saved, each with its next train
struct YourTrains: View {
    @Environment(Rail.self) private var rail

    var body: some View {
        let saved = rail.saved
        if !saved.trips.isEmpty || !saved.stations.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle(title: "Your trains", screen: .saved, action: "Edit")
                ForEach(saved.trips) { TripCard(trip: $0) }
                VStack(spacing: 2) {
                    ForEach(saved.stations) { StationNextRow(station: $0) }
                }
            }
            .animation(.snappy, value: saved.trips)
            .animation(.snappy, value: saved.stations)
        }
    }
}

/// A saved trip and the next train that makes it
private struct TripCard: View {
    let trip: SavedTrip
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator
    @State private var search = Live<TripSearch>()

    var body: some View {
        NavigationLink(value: Screen.trip(from: trip.origin.id, to: trip.destination.id)) {
            Clocked { now in content(now) }.card()
        }
        .buttonStyle(.pressable)
        .contextMenu {
            Button("Trains back", systemImage: "arrow.uturn.left") {
                navigator.open(.trip(from: trip.destination.id, to: trip.origin.id))
            }
            ShareLink(item: RailLink.trip(from: trip.origin.id, to: trip.destination.id).url)
            Button("Remove", systemImage: "bookmark.slash", role: .destructive) { rail.toggle(trip) }
        }
        .keeping(search, "\(trip.origin.id) \(trip.destination.id)") { [api = rail.api, trip] in
            try await api.trips(from: trip.origin.id, to: trip.destination.id)
        }
    }

    private func content(_ now: Date) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ends
            if let next = search.answer?.next(now: now) {
                HStack(spacing: 12) {
                    LineBar(line: next.line)
                    FigureText(next.departure.figure(now: now), size: 38)
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 2) {
                        TimeText(timing: next.departure).font(.subheadline.weight(.semibold))
                        StatusText(status: next.departure.status).font(.footnote)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                Text(details(next, now)).font(.footnote).foregroundStyle(Palette.quiet).lineLimit(2)
            } else {
                Text(instead).font(.subheadline).foregroundStyle(Palette.quiet).frame(minHeight: 40)
            }
        }
        .multilineTextAlignment(.leading)
    }

    private var ends: some View {
        HStack(spacing: 6) {
            Text(trip.origin.shortName)
            Image(systemName: "arrow.right").imageScale(.small).foregroundStyle(Palette.quiet).accessibilityLabel("to")
            Text(trip.destination.shortName)
        }
        .font(.subheadline.weight(.semibold))
        .lineLimit(2)
    }

    private var instead: String {
        search.answer != nil ? "No more direct trains today" : search.error != nil ? "Couldn’t check for trains" : " "
    }

    private func details(_ next: Trip, _ now: Date) -> String {
        let after = (search.answer?.upcoming(now: now) ?? [])
            .filter { $0.trouble == nil && $0.departure.expected > next.departure.expected }
            .prefix(2).map { ChicagoTime.clockDigits($0.departure.expected) }
        return "\(next.line.badge) · arrives \(ChicagoTime.clock(next.arrival.expected))"
            + (after.isEmpty ? "" : " · then \(after.joined(separator: ", "))")
    }
}

/// A station and the next train from it
struct StationNextRow: View {
    let station: SavedStation
    /// From the rider
    var distance: Double?
    @Environment(Rail.self) private var rail
    @State private var board = Live<Board>()

    var body: some View {
        NavigationLink(value: Screen.station(station.id)) {
            Clocked { now in content(now) }
        }
        .buttonStyle(.pressable)
        .contextMenu {
            ShareLink(item: RailLink.station(station.id).url)
            if let full = rail.stations[station.id] {
                let isSaved = rail.saved.isSaved(full)
                Button(
                    isSaved ? "Remove" : "Save", systemImage: isSaved ? "bookmark.slash" : "bookmark",
                    role: isSaved ? .destructive : nil
                ) { rail.toggle(full) }
            }
        }
        .keeping(board, station.id) { [api = rail.api, station] in try await api.board(at: station.id) }
    }

    private func content(_ now: Date) -> some View {
        let next = board.answer?.upcoming(now: now).first { !$0.timing.isOff }
        return HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(station.name).font(.callout.weight(.semibold)).lineLimit(2)
                HStack(spacing: 6) {
                    LineDots(lineIDs: next.map { [$0.line.id] } ?? station.lineIDs)
                    Text(detail(next)).font(.footnote).foregroundStyle(Palette.quiet).lineLimit(1)
                }
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 8)
            if let next {
                VStack(alignment: .trailing, spacing: 2) {
                    FigureText(next.timing.figure(now: now), size: 21)
                    StatusText(status: next.timing.status).font(.footnote)
                }
                .layoutPriority(1)
            } else {
                Text(board.answer != nil ? "No more today" : board.error != nil ? "Couldn’t check" : "")
                    .font(.footnote)
                    .foregroundStyle(Palette.quiet)
            }
        }
        .frame(minHeight: 60)
    }

    private func detail(_ next: Departure?) -> String {
        let away = distance.map { meters in
            Measurement(value: meters, unit: UnitLength.meters).formatted(.measurement(width: .abbreviated, usage: .road))
        }
        let train = next.map { "\($0.line.badge) to \($0.train.headsign)" }
        return [away, train].compactMap(\.self).joined(separator: " · ")
    }
}

/// Putting saved places in order, and letting them go
struct SavedScreen: View {
    @Environment(Rail.self) private var rail

    var body: some View {
        let saved = rail.saved
        List {
            if !saved.trips.isEmpty {
                Section("Trips") {
                    ForEach(saved.trips) { trip in
                        row("\(trip.origin.shortName) to \(trip.destination.shortName)", nil)
                    }
                    .onDelete { offsets in
                        for id in offsets.map({ saved.trips[$0].id }) { saved.removeTrip(id) }
                        rail.savedChanged()
                    }
                    .onMove { source, destination in
                        saved.moveTrips(fromOffsets: source, toOffset: destination)
                        rail.savedChanged()
                    }
                }
            }
            if !saved.stations.isEmpty {
                Section("Stations") {
                    ForEach(saved.stations) { row($0.name, $0.subtitle) }
                        .onDelete { offsets in
                            for id in offsets.map({ saved.stations[$0].id }) { saved.removeStation(id) }
                            rail.savedChanged()
                        }
                        .onMove { source, destination in
                            saved.moveStations(fromOffsets: source, toOffset: destination)
                            rail.savedChanged()
                        }
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .environment(\.editMode, .constant(.active))
        .overlay {
            if saved.trips.isEmpty, saved.stations.isEmpty {
                Notice(
                    symbol: "bookmark", title: "Nothing saved",
                    message: "Save a station or a trip and its next train shows on the start page."
                )
                .gutter()
            }
        }
        .navigationTitle("Saved")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func row(_ title: String, _ detail: String?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).fontWeight(.medium)
            if let detail { Text(detail).font(.footnote).foregroundStyle(Palette.quiet) }
        }
        .frame(minHeight: 44)
        .listRowBackground(Palette.card)
    }
}
