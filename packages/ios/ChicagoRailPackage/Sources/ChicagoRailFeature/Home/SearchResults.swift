import ChicagoRailKit
import SwiftUI

/// Stations and trains that match what's typed; before that, the ones looked at lately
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

/// Recent stations, or the big downtown ones for someone who has none
struct StationSuggestions: View {
    let pick: (Station) -> Void
    @Environment(Rail.self) private var rail

    var body: some View {
        let recents = rail.recents.stationIDs.compactMap { rail.stations[$0] }
        SectionTitle(title: recents.isEmpty ? "Downtown" : "Recent")
        ForEach(recents.isEmpty ? downtown : recents) { station in
            StationRow(station: station) { pick(station) }
        }
    }

    private var downtown: [Station] {
        ["CUS", "OTC", "MILLENNIUM", "LSS", "40380"].compactMap { rail.stations[$0] }
    }
}

/// A station to choose
struct StationRow: View {
    let station: Station
    var query = ""
    let pick: () -> Void

    var body: some View {
        Button(action: pick) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 5) {
                    Text(station.name).font(.callout.weight(.semibold))
                    if let alias = station.matchedAlias(query) {
                        Text(alias).font(.footnote).foregroundStyle(Palette.quiet)
                    }
                    LinePills(lineIDs: station.lineIDs)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(.vertical, 11)
        }
        .buttonStyle(.pressable)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([station.name, station.matchedAlias(query), station.subtitle].compactMap(\.self).joined(separator: ", "))
        .accessibilityAddTraits(.isButton)
    }
}
