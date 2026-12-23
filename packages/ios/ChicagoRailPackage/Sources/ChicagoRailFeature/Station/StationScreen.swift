import ChicagoRailKit
import SwiftUI

/// What a rider can catch at a station
struct StationScreen: View {
    let id: String
    @State private var chosenDay: ServiceDay?
    @State private var lineID: String?
    @State private var chosenDirection: Direction?
    @State private var board = Live<Board>()
    /// Its name has scrolled away, so the bar gives it
    @State private var isScrolled = false
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator
    @Environment(\.verticalSizeClass) private var height

    init(id: String, day: ServiceDay?) {
        self.id = id
        _chosenDay = State(initialValue: day)
    }

    private var name: String { station?.shortName ?? "Station" }
    /// A phone on its side has no height to spare for a large title
    private var hasLargeTitle: Bool { height != .compact }
    private var station: Station? { rail.stations[id] ?? board.answer?.station }
    private var day: ServiceDay { .showing(chosenDay, now: rail.now) }
    private var isToday: Bool { day == rail.today }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 14) {
                // Not the system's large title, which goes missing after a screen without one and on an iPad on its side
                if hasLargeTitle {
                    Text(name).font(.largeTitle.bold()).lineLimit(2).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader)
                }
                HStack {
                    if isToday { Freshness(answer: board.answer) }
                    Spacer()
                    // With several, the filter names them
                    if let lines = station?.lineIDs, lines.count == 1 { LineBars(lineIDs: lines) }
                }
                choices
                if let board = board.answer {
                    AlertsCard(board.alerts)
                    Clocked { now in trains(board, now) }
                } else if let error = board.error {
                    Notice(error) { board.retry() }
                } else {
                    LoadingRows()
                }
            }
            .gutter()
            .padding(.bottom, 24)
        }
        .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 44 } action: { _, isPast in
            withAnimation(.snappy(duration: 0.25)) { isScrolled = isPast }
        }
        .refreshable { await board.refresh() }
        .navigationTitle(name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { toolbar }
        .keeping(board, "\(id) \(day.rawValue)") { [id, day] api in try await api.board(at: id, day: day) }
    }

    @ViewBuilder private var choices: some View {
        VStack(alignment: .leading, spacing: 4) {
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    DayMenu(day: Binding { day } set: { chosenDay = $0 })
                    Button {
                        navigator.open(.trip(from: id, to: nil, day: isToday ? nil : day))
                    } label: {
                        HStack(spacing: 6) {
                            Text("Going to…")
                            Image(systemName: "chevron.right").imageScale(.small).foregroundStyle(Palette.quiet)
                        }
                        .chip()
                    }
                    .buttonStyle(.pressable)
                    .accessibilityHint("Finds direct trains to another station")
                }
            }
            .scrollIndicators(.hidden)
            .scrollClipDisabled()
            if let lines = board.answer?.lines, lines.count > 1 {
                LineFilter(lines: lines, selection: $lineID)
            }
        }
    }

    @ViewBuilder private func trains(_ board: Board, _ now: Date) -> some View {
        if board.upcoming(now: now, lineID: lineID).isEmpty {
            Notice(
                symbol: "moon.zzz", title: isToday ? "No more trains today" : "No trains that day",
                message: "Nothing \(isToday ? "else " : "")leaves \(station?.shortName ?? "here")\(lineID == nil ? "" : " on this line").",
                actionName: lineID == nil ? "See the next day" : "Show all lines"
            ) {
                if lineID == nil { chosenDay = day.adding(days: 1) } else { lineID = nil }
            }
        } else if id.isLStation, isToday {
            CountdownBoard(countdowns: board.countdowns(now: now, lineID: lineID))
        } else {
            let bothWays = board.goesBothWays(now: now, lineID: lineID)
            let direction = chosenDirection ?? .likely(now: now)
            VStack(alignment: .leading, spacing: 12) {
                if bothWays {
                    DirectionPicker(selection: Binding { direction } set: { chosenDirection = $0 })
                }
                DepartureList(
                    departures: board.upcoming(now: now, lineID: lineID, direction: bothWays ? direction : nil),
                    now: isToday ? now : nil
                )
            }
        }
    }

    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .principal) {
            let isShown = isScrolled || !hasLargeTitle
            Text(name).font(.headline).lineLimit(1).opacity(isShown ? 1 : 0).accessibilityHidden(!isShown)
        }
        ToolbarItem(placement: .topBarTrailing) { ShareLink(item: RailLink.station(id, day: isToday ? nil : day).url) }
    }
}

extension String {
    /// The L's stations are numbers; Metra's are words
    var isLStation: Bool { StationRef(id: self, name: "").isL }
}
