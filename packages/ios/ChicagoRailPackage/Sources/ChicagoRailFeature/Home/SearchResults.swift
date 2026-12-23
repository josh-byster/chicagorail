import ChicagoRailKit
import SwiftUI

/// Stations and trains that match what's typed; before that, the likeliest stations
struct SearchResults: View {
    let query: String
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator

    var body: some View {
        LazyVStack(alignment: .leading, spacing: 0) {
            if query.trimmingCharacters(in: .whitespaces).isEmpty {
                StationSuggestions(pick: pick)
            } else {
                let stations = rail.allStations.matching(query).prefix(40)
                let trains = (rail.metraTrains.answer?.vehicles ?? []).filter { $0.matches(query) }.byLineAndNumber()
                ForEach(stations) { station in
                    StationRow(station: station, query: query) { pick(station) }
                }
                if !trains.isEmpty {
                    SectionTitle(title: "Running now")
                    ForEach(trains) { LiveTrainRow(vehicle: $0) }
                }
                if stations.isEmpty, trains.isEmpty { NothingFound(query: query) }
            }
        }
    }

    private func pick(_ station: Station) {
        rail.recents.add(station)
        navigator.open(.station(station.id))
    }
}

struct NothingFound: View {
    let query: String

    var body: some View {
        Notice(symbol: "magnifyingglass", title: "Nothing called “\(query)”", message: "Try part of a station’s name, or a train’s number.")
            .padding(.top, 8)
    }
}

/// Before anything is typed: the closest stations once the rider has asked for them, the ones looked at lately, then all
struct StationSuggestions: View {
    let pick: (Station) -> Void
    @Environment(Rail.self) private var rail

    var body: some View {
        let near = rail.locator.area.map { rail.allStations.nearest(to: $0, limit: 3) } ?? []
        let nearIDs = Set(near.map(\.station.id))
        let recents = rail.recents.stationIDs.filter { !nearIDs.contains($0) }.compactMap { rail.stations[$0] }
        let shown = nearIDs.union(recents.map(\.id))
        if !near.isEmpty {
            SectionTitle(title: "Near you")
            ForEach(near, id: \.station.id) { found in
                StationRow(station: found.station, away: found.away) { pick(found.station) }
            }
        }
        if !recents.isEmpty {
            SectionTitle(title: "Recent")
            ForEach(recents) { station in
                StationRow(station: station) { pick(station) }
            }
        }
        if near.isEmpty { NearMeButton() }
        SectionTitle(title: "All stations")
        ForEach(rail.allStations.filter { !shown.contains($0.id) }.byName()) { station in
            StationRow(station: station) { pick(station) }
        }
    }
}

/// Finds the closest stations. Pressing it is what asks where the rider is.
private struct NearMeButton: View {
    @Environment(Rail.self) private var rail
    @Environment(\.openURL) private var openURL

    var body: some View {
        let state = rail.locator.state
        Button {
            if state == .denied, let url = URL(string: UIApplication.openSettingsURLString) {
                openURL(url)
            } else {
                Task { await rail.locator.find() }
            }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: state == .denied ? "location.slash" : "location")
                Text(title(state)).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .font(.callout.weight(.medium))
            .frame(minHeight: 52)
        }
        .buttonStyle(.pressable)
        .disabled(state == .finding)
    }

    private func title(_ state: Locator.State) -> String {
        switch state {
        case .notAsked: "Stations near me"
        case .finding: "Finding where you are…"
        case .denied: "Location is off. Allow it in Settings."
        case .found: "No stations near you"
        }
    }
}

/// A station to choose
struct StationRow: View {
    let station: Station
    var query = ""
    /// How far off it is, when that's why it's listed
    var away: String?
    let pick: () -> Void

    var body: some View {
        Button(action: pick) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 5) {
                    Text(station.name).font(.callout.weight(.semibold))
                    if let alias = station.matchedAlias(query) {
                        Text(alias).font(.footnote).foregroundStyle(Palette.quiet)
                    }
                    LineBars(lineIDs: station.lineIDs)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                if let away { Text(away).font(.footnote).foregroundStyle(Palette.quiet).lineLimit(1).layoutPriority(1) }
            }
            .padding(.vertical, 11)
        }
        .buttonStyle(.pressable)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([station.name, station.matchedAlias(query), station.subtitle, away.map { "\($0) away" }].compactMap(\.self).joined(separator: ", "))
        .accessibilityAddTraits(.isButton)
    }
}
