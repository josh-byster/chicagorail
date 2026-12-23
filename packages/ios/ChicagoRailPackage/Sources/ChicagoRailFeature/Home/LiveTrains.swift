import ChicagoRailKit
import SwiftUI

/// A few of Metra's trains out there now, going the way most riders are
struct LiveNow: View {
    @Environment(Rail.self) private var rail

    private static let shown = 4

    var body: some View {
        let live = rail.metraTrains
        VStack(alignment: .leading, spacing: 2) {
            if let trains = live.answer?.vehicles {
                if !trains.isEmpty {
                    SectionTitle(title: "Live trains", screen: .liveTrains, action: "All \(trains.count)")
                    Clocked { now in
                        ForEach(soonest(trains, now)) { LiveTrainRow(vehicle: $0, now: now) }
                    }
                }
            } else if let error = live.error {
                Notice(error) { Task { await live.refresh() } }
            } else {
                SectionTitle(title: "Live trains")
                LoadingRows(count: Self.shown)
            }
        }
    }

    private func soonest(_ trains: [Vehicle], _ now: Date) -> [Vehicle] {
        let likely = trains.filter { $0.train.direction == .likely(now: now) }
        return Array((likely.isEmpty ? trains : likely).bySoonestArrival().prefix(Self.shown))
    }
}

/// A train under way: where it's going and how far along it is
struct LiveTrainRow: View {
    let vehicle: Vehicle
    let now: Date

    var body: some View {
        NavigationLink(value: Screen.train(vehicle.id)) {
            HStack(spacing: 14) {
                LineBar(line: vehicle.line)
                VStack(alignment: .leading, spacing: 5) {
                    HStack(alignment: .firstTextBaseline) {
                        title.font(.callout.weight(.semibold)).lineLimit(1)
                        Spacer(minLength: 8)
                        Ticking(ChicagoTime.clock(vehicle.arrives.expected)).font(.callout.weight(.semibold)).layoutPriority(1)
                    }
                    RunBar(fraction: vehicle.journey.fraction(now: now), color: Color(vehicle.line.color))
                    HStack {
                        Text(next).foregroundStyle(Palette.quiet).lineLimit(1)
                        Spacer(minLength: 8)
                        StatusText(status: vehicle.status).layoutPriority(1)
                    }
                    .font(.footnote)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, 10)
        }
        .buttonStyle(.pressable)
        .contextMenu { ShareLink(item: RailLink.train(vehicle.id).url) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(vehicle.spoken(now: now))
        .accessibilityAddTraits(.isButton)
    }

    private var title: Text {
        guard let number = vehicle.train.number else { return Text("\(vehicle.line.badge) to \(vehicle.train.headsign)") }
        return Text(number) + Text(" to ").fontWeight(.regular).foregroundStyle(Palette.quiet) + Text(vehicle.train.headsign)
    }

    private var next: String {
        guard let stop = vehicle.nextStop else { return vehicle.line.badge }
        let wait = vehicle.nextTiming.map { $0.wait(now: now) }
        return "\(vehicle.line.badge) · \(stop.shortName)" + (wait.map { $0.isNow ? " now" : " \($0.phrase)" } ?? "")
    }
}

/// All of Metra's trains out there now
struct LiveTrainsScreen: View {
    @Environment(Rail.self) private var rail
    @State private var direction: Direction?
    @State private var lineID: String?

    var body: some View {
        ScrollView {
            Group {
                if let answer = rail.metraTrains.answer {
                    if answer.vehicles.isEmpty {
                        Notice(
                            symbol: "tram", title: answer.isLive ? "No trains right now" : "No live trains",
                            message: answer.isLive ? "None of Metra’s trains are out." : "Metra isn’t saying where its trains are."
                        )
                    } else {
                        Clocked { now in list(answer.vehicles, now) }
                    }
                } else if let error = rail.metraTrains.error {
                    Notice(error) { Task { await rail.metraTrains.refresh() } }
                } else {
                    LoadingRows()
                }
            }
            .gutter()
            .padding(.vertical, 8)
        }
        .refreshable { await rail.metraTrains.refresh() }
        .navigationTitle("Live trains")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func list(_ trains: [Vehicle], _ now: Date) -> some View {
        let way = direction ?? .likely(now: now)
        let shown = trains
            .filter { $0.train.direction == way && (lineID == nil || $0.line.id == lineID) }
            .bySoonestArrival()
        return VStack(alignment: .leading, spacing: 4) {
            DirectionPicker(selection: Binding { way } set: { direction = $0 })
            LineFilter(lines: Set(trains.map(\.line)).sorted { $0.id < $1.id }, selection: $lineID).padding(.vertical, 6)
            ForEach(shown) { LiveTrainRow(vehicle: $0, now: now) }
            if shown.isEmpty {
                Text("No \(way.label.lowercased()) trains on this line right now.")
                    .font(.subheadline).foregroundStyle(Palette.quiet).padding(.vertical, 20)
            }
        }
    }
}

/// Toward downtown or away from it
struct DirectionPicker: View {
    @Binding var selection: Direction

    var body: some View {
        Picker("Direction", selection: $selection.animation(.snappy)) {
            ForEach(Direction.allCases, id: \.self) { Text($0.label).tag($0) }
        }
        .pickerStyle(.segmented)
        .sensoryFeedback(.selection, trigger: selection)
    }
}
