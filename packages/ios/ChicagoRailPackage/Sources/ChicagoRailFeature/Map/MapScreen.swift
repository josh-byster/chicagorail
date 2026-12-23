import ChicagoRailKit
import SwiftUI

/// The live map behind everything, and the few things that sit on it
struct MapScreen: View {
    /// The width of the panel beside it; nil when a sheet covers its lower part instead
    let panelWidth: Double?
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator
    /// Goes up each time the rider asks to see where they are
    @State private var locateRequests = 0

    var body: some View {
        GeometryReader { proxy in
            RailMap(
                metraTrains: rail.metraTrains.answer?.vehicles ?? [],
                lTrains: rail.lTrains.answer?.vehicles ?? [],
                oldTrains: oldTrains,
                stations: rail.allStations,
                focus: focus,
                rider: rail.locator.coordinate,
                locateRequests: locateRequests,
                insets: insets(proxy),
                covers: covers(proxy)
            ) { navigator.open($0) }
                .ignoresSafeArea()
            HStack(alignment: .top) {
                Wordmark().padding(.top, 10)
                Spacer()
                locateButton
            }
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .padding(.leading, 20 + (panelWidth ?? 0))
            .padding(.trailing, 14)
            .padding(.top, 4)
        }
    }

    private var locateButton: some View {
        Button {
            Task {
                await rail.locator.find()
                if rail.locator.coordinate != nil { locateRequests += 1 }
            }
        } label: {
            Image(systemName: rail.locator.coordinate == nil ? "location" : "location.fill")
                .fontWeight(.medium)
                .foregroundStyle(Palette.ink)
                .frame(width: 46, height: 46)
                .background(Palette.panel, in: .circle)
                .overlay { Circle().strokeBorder(Palette.hairline) }
        }
        .buttonStyle(.pressable)
        .accessibilityLabel("Show where I am")
        .sensoryFeedback(.impact(weight: .light), trigger: locateRequests)
    }

    /// What the panel or sheet covers. A sheet that covers nearly all of it leaves nothing to frame, so then the
    /// map stays as it was for the half-height one.
    private func insets(_ proxy: GeometryProxy) -> UIEdgeInsets {
        let top = proxy.safeAreaInsets.top
        guard panelWidth == nil else {
            return UIEdgeInsets(top: top + 8, left: proxy.safeAreaInsets.leading + (panelWidth ?? 0), bottom: proxy.safeAreaInsets.bottom, right: proxy.safeAreaInsets.trailing + 8)
        }
        let sheet = navigator.height == .low
            ? SheetHeight.lowPoints + proxy.safeAreaInsets.bottom : proxy.size.height * SheetHeight.halfFraction + proxy.safeAreaInsets.bottom
        return UIEdgeInsets(top: top + 40, left: 8, bottom: sheet, right: 8)
    }

    private var oldTrains: [Agency] {
        (rail.isOld(rail.metraTrains) ? [.metra] : []) + (rail.isOld(rail.lTrains) ? [.cta] : [])
    }

    /// What the wordmark and the button cover
    private func covers(_ proxy: GeometryProxy) -> [CGRect] {
        let edges = proxy.safeAreaInsets
        let width = proxy.size.width + edges.leading + edges.trailing
        return [
            CGRect(x: edges.leading + 20 + (panelWidth ?? 0), y: edges.top + 10, width: 170, height: 30),
            CGRect(x: width - edges.trailing - 14 - 46, y: edges.top + 4, width: 46, height: 46),
        ]
    }

    /// What's open in the sheet, as places and lines on the map. Nil while that isn't known yet: the map stays as it is
    /// rather than going back to all of Metra for a moment.
    private var focus: MapFocus? {
        switch navigator.path.last {
        case .station(let id, _):
            return MapFocus(key: id, stationIDs: [id], lineIDs: rail.stations[id]?.lineIDs ?? [])
        case .trip:
            let ends = navigator.shownTrip.compactMap { rail.stations[$0] }
            guard let first = ends.first else { return .everything }
            let shared = ends.dropFirst().reduce(Set(first.lineIDs)) { $0.intersection($1.lineIDs) }
            return MapFocus(
                key: navigator.shownTrip.joined(separator: " "), stationIDs: ends.map(\.id),
                lineIDs: shared.isEmpty ? first.lineIDs : Array(shared)
            )
        case .train(let id, let day):
            guard let run = navigator.shownTrain, run.train.tripID == id, day == nil || run.day == day else { return nil }
            // The part of its run that matters: from the stop it has just left
            let ahead = run.stops.dropFirst(max(0, (run.nextIndex ?? 0) - 1))
            return MapFocus(key: id, stationIDs: ahead.map(\.station.id), lineIDs: [run.line.id], train: run.id)
        case .nearby:
            guard let rider = rail.locator.area else { return .everything }
            return MapFocus(key: "near \(rider.latitude) \(rider.longitude)", rider: rider)
        case .liveTrains, .alerts, nil:
            return .everything
        }
    }
}

/// What the map is asked to show
struct MapFocus: Equatable {
    /// The map moves only when this changes, so it doesn't pull away from someone looking around
    let key: String
    var stationIDs: [String] = []
    /// The rest of the lines fall back. Empty for all of them alike.
    var lineIDs: [String] = []
    var train: RunID?
    var rider: Coordinate?

    static let everything = MapFocus(key: "")
}
