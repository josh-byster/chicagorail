import ChicagoRailKit
import SwiftUI

/// Direct trains between two stations. While an end is open, this is where it's chosen.
struct TripScreen: View {
    @State private var ends: TripEnds
    @State private var asking: TripEnds.End?
    @State private var query = ""
    @State private var chosenDay: ServiceDay?
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator

    init(from: String?, to: String?, day: ServiceDay?) {
        _ends = State(initialValue: TripEnds(from: from, to: to))
        _asking = State(initialValue: from == nil ? .from : to == nil ? .to : nil)
        _chosenDay = State(initialValue: day)
    }

    private var day: ServiceDay { chosenDay ?? rail.today }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                TripFields(ends: $ends, asking: $asking, query: $query)
                if let asking {
                    StationChoice(ends: ends, asking: asking, query: query) { pick($0, for: asking) }
                } else if let from = ends.from, let to = ends.to {
                    DayMenu(day: Binding { day } set: { chosenDay = $0 })
                    TripResults(from: from, to: to, day: day)
                        .id("\(from) \(to)")
                }
            }
            .gutter()
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.immediately)
        .navigationTitle(asking == nil ? "Trip" : "Plan a trip")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { toolbar }
        .onAppear { showOnMap() }
        .onChange(of: ends) { showOnMap() }
        .onChange(of: asking, initial: true) { navigator.height = asking == nil ? .half : .full }
    }

    private func showOnMap() { navigator.shownTrip = [ends.from, ends.to].compactMap(\.self) }

    private func pick(_ station: Station, for end: TripEnds.End) {
        rail.saved.visited(station)
        query = ""
        withAnimation(.snappy) {
            ends[end] = station.id
            // The other end can't be the same station, and Metra and the L don't share trains
            if let other = ends[end.other], other == station.id || other.isLStation != station.isL { ends[end.other] = nil }
            asking = ends[end.other] == nil ? end.other : nil
        }
    }

    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .topBarTrailing) {
            if asking == nil, let from = ends.from.flatMap({ rail.stations[$0] }), let to = ends.to.flatMap({ rail.stations[$0] }) {
                let trip = SavedTrip(from: SavedStation(from), to: SavedStation(to))
                ShareLink(item: RailLink.trip(from: from.id, to: to.id, day: day == rail.today ? nil : day).url)
                SaveButton(isSaved: rail.saved.isSaved(trip.id), what: "trip") { rail.toggle(trip) }
            }
        }
    }
}

/// Where a trip goes from and to, by station id
struct TripEnds: Equatable {
    var from, to: String?

    enum End: Hashable {
        case from, to
        var other: End { self == .from ? .to : .from }
        var name: String { self == .from ? "From" : "To" }
    }

    subscript(end: End) -> String? {
        get { end == .from ? from : to }
        set { if end == .from { from = newValue } else { to = newValue } }
    }
}

/// From and To in one tile, each a field while it's being chosen, with a button to swap them
private struct TripFields: View {
    @Binding var ends: TripEnds
    @Binding var asking: TripEnds.End?
    @Binding var query: String
    @Environment(Rail.self) private var rail
    @FocusState private var focused: TripEnds.End?
    @State private var turns = 0.0

    var body: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 0) {
                field(.from)
                Rectangle().fill(Palette.raised).frame(height: 1)
                field(.to)
            }
            Button {
                withAnimation(.snappy) {
                    ends = TripEnds(from: ends.to, to: ends.from)
                    if let end = asking { asking = end.other }
                    turns += 180
                }
            } label: {
                Image(systemName: "arrow.up.arrow.down")
                    .fontWeight(.medium)
                    .rotationEffect(.degrees(turns))
                    .frame(width: 44, height: 44)
                    .background(Palette.raised, in: .circle)
            }
            .buttonStyle(.pressable)
            .disabled(ends.from == nil && ends.to == nil)
            .accessibilityLabel("Swap stations")
            .sensoryFeedback(.impact(weight: .light), trigger: turns)
        }
        .padding(.leading, 16)
        .padding(.trailing, 12)
        .background(Palette.card, in: .rect(cornerRadius: 20))
        .onChange(of: asking) { focused = asking }
        .task {
            // Once the screen has slid in: the keyboard would hold it up
            try? await Task.sleep(for: .milliseconds(500))
            focused = asking
        }
    }

    private func field(_ end: TripEnds.End) -> some View {
        HStack(spacing: 12) {
            Text(end.name).font(.footnote).foregroundStyle(Palette.quiet).frame(minWidth: 34, alignment: .leading)
            if asking == end {
                TextField("", text: $query, prompt: Text("Choose a station").foregroundStyle(Palette.quiet))
                    .focused($focused, equals: end)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.words)
                    .accessibilityLabel(end.name)
            } else {
                Button {
                    query = ""
                    asking = end
                } label: {
                    let name = ends[end].flatMap { rail.stations[$0] }?.name
                    Text(name ?? ends[end] ?? "Choose a station")
                        .foregroundStyle(ends[end] == nil ? Palette.quiet : Palette.ink)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, minHeight: 50, alignment: .leading)
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(end.name): \(ends[end].flatMap { rail.stations[$0] }?.name ?? "choose a station")")
            }
        }
        .fontWeight(.semibold)
        .frame(minHeight: 50)
    }
}

/// The stations one end can be: with the other end chosen, only those a direct train runs to
private struct StationChoice: View {
    let ends: TripEnds
    let asking: TripEnds.End
    let query: String
    let pick: (Station) -> Void
    @Environment(Rail.self) private var rail
    @State private var reachable = Live<[StationRef]>()

    var body: some View {
        LazyVStack(alignment: .leading, spacing: 0) {
            let stations = choices
            if query.isEmpty, stations == nil {
                StationSuggestions(pick: pick)
            } else {
                if query.isEmpty { SectionTitle(title: asking == .to ? "Direct trains go to" : "Direct trains come from") }
                let shown = query.isEmpty ? stations ?? [] : (stations ?? rail.allStations).matching(query)
                ForEach(shown) { station in
                    StationRow(station: station, query: query) { pick(station) }
                }
                if shown.isEmpty, !query.isEmpty { NothingFound(query: query) }
            }
        }
        .keeping(reachable, "\(asking) \(ends[asking.other] ?? "")", every: .seconds(3600)) { [api = rail.api, ends, asking] in
            guard let other = ends[asking.other] else { return [] }
            return asking == .to ? try await api.destinations(from: other) : try await api.origins(to: other)
        }
    }

    /// Nil until it's known, or when the other end is open too
    private var choices: [Station]? {
        guard ends[asking.other] != nil, let answer = reachable.answer, !answer.isEmpty else { return nil }
        return answer.compactMap { rail.stations[$0.id] }.sorted { $0.name < $1.name }
    }
}
