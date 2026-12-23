import ChicagoRailKit
import SwiftUI

/// Every one of Metra's trains out there now, one direction at a time, the soonest to get in first
struct LiveTrains: View {
    @Environment(Rail.self) private var rail
    @State private var direction: Direction?
    @State private var lineID: String?

    var body: some View {
        let live = rail.metraTrains
        LazyVStack(alignment: .leading, spacing: 0) {
            if let answer = live.answer {
                if !answer.vehicles.isEmpty { list(answer.vehicles) } else if !answer.isLive {
                    Text("Metra isn’t saying where its trains are right now.").font(.subheadline).foregroundStyle(Palette.quiet)
                }
            } else if let error = live.error {
                Notice(error) { Task { await live.refresh() } }
            } else {
                SectionTitle(title: "Live trains")
                LoadingRows()
            }
        }
    }

    @ViewBuilder private func list(_ trains: [Vehicle]) -> some View {
        let way = direction ?? .likely(now: rail.now)
        let shown = trains
            .filter { $0.train.direction == way && (lineID == nil || $0.line.id == lineID) }
            .bySoonestArrival()
        SectionTitle(title: "Live trains")
        DirectionPicker(selection: Binding { way } set: { direction = $0 }).padding(.top, 4)
        LineFilter(lines: Set(trains.map(\.line)).sorted { $0.id < $1.id }, selection: $lineID).padding(.vertical, 8)
        ForEach(Array(shown.enumerated()), id: \.element.id) { index, vehicle in
            LiveTrainRow(vehicle: vehicle).arriving(index)
        }
        if shown.isEmpty {
            Text("No \(way.label.lowercased()) trains on this line right now.")
                .font(.subheadline).foregroundStyle(Palette.quiet).padding(.vertical, 20)
        }
    }
}

/// A train under way: where it's going and how far along it is
struct LiveTrainRow: View {
    let vehicle: Vehicle

    var body: some View {
        NavigationLink(value: Screen.train(vehicle.id)) {
            Clocked { now in content(now) }
        }
        .buttonStyle(.pressable)
        .contextMenu { ShareLink(item: RailLink.train(vehicle.id).url) }
    }

    private func content(_ now: Date) -> some View {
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
                    Text(next(now)).foregroundStyle(Palette.quiet).lineLimit(1)
                    Spacer(minLength: 8)
                    StatusText(status: vehicle.status).layoutPriority(1)
                }
                .font(.footnote)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.vertical, 10)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(vehicle.spoken(now: now))
    }

    private var title: Text {
        guard let number = vehicle.train.number else { return Text("\(vehicle.line.badge) to \(vehicle.train.headsign)") }
        return Text(number) + Text(" to ").fontWeight(.regular).foregroundStyle(Palette.quiet) + Text(vehicle.train.headsign)
    }

    private func next(_ now: Date) -> String {
        guard let stop = vehicle.nextStop else { return vehicle.line.badge }
        let wait = vehicle.nextTiming.map { $0.wait(now: now) }
        return "\(vehicle.line.badge) · \(stop.shortName)" + (wait.map { $0.isNow ? " now" : " \($0.phrase)" } ?? "")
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
