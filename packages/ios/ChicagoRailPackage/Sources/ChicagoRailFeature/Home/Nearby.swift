import ChicagoRailKit
import SwiftUI

/// The stations closest to the rider, each with its next train. Opening it is what asks for their location.
struct NearbyScreen: View {
    @Environment(Rail.self) private var rail
    @Environment(\.openURL) private var openURL
    @State private var stations = Live<[Station]>()

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 2) {
                switch rail.locator.state {
                case .notAsked: Color.clear.frame(height: 1)
                case .finding: LoadingRows()
                case .denied:
                    Notice(
                        symbol: "location.slash", title: "Location is off",
                        message: "Allow it in Settings to see the stations around you.", actionName: "Open Settings"
                    ) {
                        if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
                    }
                case .found(let place): list(rail.locator.area ?? place)
                }
            }
            .gutter()
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .refreshable {
            await rail.locator.find()
            await stations.refresh()
        }
        .navigationTitle("Near you")
        .navigationBarTitleDisplayMode(.inline)
        .task { await rail.locator.find() }
    }

    private func list(_ place: Coordinate) -> some View {
        Group {
            if let found = stations.answer {
                ForEach(Array(found.enumerated()), id: \.element.id) { index, station in
                    StationNextRow(station: station).arriving(index)
                }
            } else if let error = stations.error {
                Notice(error) { stations.retry() }
            } else {
                LoadingRows()
            }
        }
        .keeping(stations, "\(place.latitude),\(place.longitude)", every: .seconds(600)) { api in
            try await api.stations(near: place, limit: 8)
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
        .keeping(board, station.id) { [station] api in try await api.board(at: station.id) }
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
                    FigureText(next.timing.figure(now: now), size: 22)
                    if next.timing.status.isNews || next.timing.status == .live { StatusText(status: next.timing.status).font(.footnote) }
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
