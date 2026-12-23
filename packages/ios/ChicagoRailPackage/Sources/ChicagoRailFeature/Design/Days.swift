import ChicagoRailKit
import SwiftUI

/// Today, tomorrow, the rest of the week, or a date from the calendar
struct DayMenu: View {
    @Binding var day: ServiceDay
    @Environment(Rail.self) private var rail
    @State private var isPicking = false

    var body: some View {
        Menu {
            Picker("Day", selection: $day) {
                ForEach(0..<7, id: \.self) { offset in
                    let day = rail.today.adding(days: offset)
                    Text(day.label(now: rail.now)).tag(day)
                }
            }
            Button("Another day…", systemImage: "calendar") { isPicking = true }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: "calendar")
                Text(day.shortDateLabel(now: rail.now))
                Image(systemName: "chevron.down").imageScale(.small).foregroundStyle(Palette.quiet)
            }
            .chip()
        }
        .accessibilityLabel("Day: \(day.dateLabel(now: rail.now))")
        .sensoryFeedback(.selection, trigger: day)
        .sheet(isPresented: $isPicking) {
            DayPicker(day: $day).presentationDetents([.medium, .large]).presentationBackground(Palette.panel)
        }
    }
}

private struct DayPicker: View {
    @Binding var day: ServiceDay
    @Environment(\.dismiss) private var dismiss
    @Environment(Rail.self) private var rail

    var body: some View {
        NavigationStack {
            ScrollView {
                DatePicker("Day", selection: chosen, in: rail.today.noon..., displayedComponents: .date)
                    .datePickerStyle(.graphical)
                    .environment(\.timeZone, ChicagoTime.timeZone)
                    .gutter()
            }
            .navigationTitle("Day")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() } }
        }
        .tint(Palette.ink)
    }

    private var chosen: Binding<Date> {
        Binding { day.noon } set: { day = ServiceDay(containing: $0) }
    }
}

/// Where the date turns in a list of a day's trains, which runs past midnight
struct DayBreak: View {
    var body: some View {
        HStack(spacing: 12) {
            Text("After midnight").font(.footnote.weight(.medium)).foregroundStyle(Palette.quiet)
            Rectangle().fill(Palette.hairline).frame(height: 1)
        }
        .padding(.vertical, 8)
        .accessibilityAddTraits(.isHeader)
    }

    static func isBetween(_ earlier: Date?, and later: Date) -> Bool {
        earlier.map { ServiceDay(containing: later) > ServiceDay(containing: $0) } ?? false
    }
}
