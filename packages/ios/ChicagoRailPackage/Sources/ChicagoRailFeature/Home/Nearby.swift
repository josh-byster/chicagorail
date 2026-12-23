import ChicagoRailKit
import SwiftUI

/// Stations around the rider, once they've asked for them
struct Nearby: View {
    @Environment(Rail.self) private var rail
    @Environment(\.openURL) private var openURL
    @State private var stations = Live<[Station]>()

    private static let shown = 3

    var body: some View {
        switch rail.locator.state {
        case .notAsked, .finding:
            EmptyView()
        case .denied:
            Notice(
                symbol: "location.slash", title: "Location is off",
                message: "Allow it in Settings to see the stations around you.", actionName: "Open Settings"
            ) {
                if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
            }
        case .found(let place):
            VStack(alignment: .leading, spacing: 2) {
                SectionTitle(title: "Near you")
                if let found = stations.answer {
                    ForEach(found) { StationNextRow(station: $0) }
                } else if stations.error != nil {
                    Text("Couldn’t look up stations near you.").font(.subheadline).foregroundStyle(Palette.quiet)
                } else {
                    LoadingRows(count: Self.shown)
                }
            }
            .keeping(stations, "\(place.latitude),\(place.longitude)", every: .seconds(600)) { [api = rail.api] in
                try await api.stations(near: place, limit: Self.shown)
            }
        }
    }
}

/// A station and the next train from it
private struct StationNextRow: View {
    let station: Station
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(Rail.self) private var rail
    @State private var board = Live<Board>()

    var body: some View {
        NavigationLink(value: Screen.station(station.id)) {
            Clocked { now in content(now) }
        }
        .buttonStyle(.pressable)
        .contextMenu { ShareLink(item: RailLink.station(station.id).url) }
        .keeping(board, station.id) { [api = rail.api, station] in try await api.board(at: station.id) }
    }

    private func content(_ now: Date) -> some View {
        let next = board.answer?.upcoming(now: now).first { !$0.timing.isOff }
        return Sides {
            VStack(alignment: .leading, spacing: 5) {
                Text(station.name).font(.callout.weight(.semibold)).lineLimit(2)
                LineBars(lineIDs: station.lineIDs)
                Text(detail(next)).font(.footnote).foregroundStyle(Palette.quiet).lineLimit(1)
            }
            .multilineTextAlignment(.leading)
        } trailing: {
            if let next {
                VStack(alignment: .farSide(typeSize), spacing: 2) {
                    FigureText(next.timing.figure(now: now), size: 21)
                    StatusText(status: next.timing.status).font(.footnote)
                }
            } else {
                Text(board.answer != nil ? "No more today" : board.error != nil ? "Couldn’t check" : "")
                    .font(.footnote)
                    .foregroundStyle(Palette.quiet)
            }
        }
        .padding(.vertical, 11)
    }

    private func detail(_ next: Departure?) -> String {
        let away = station.distanceMeters.map { meters in
            Measurement(value: meters, unit: UnitLength.meters).formatted(.measurement(width: .abbreviated, usage: .road))
        }
        let train = next.map { "\($0.line.badge) to \($0.train.headsign)" }
        return [away, train].compactMap(\.self).joined(separator: " · ")
    }
}
