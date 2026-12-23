import ChicagoRailKit
import SwiftUI

/// Alerts folded into one quiet line, which opens where it is
struct AlertsLine: View {
    let title: String
    let alerts: [ServiceAlert]
    @State private var isOpen = false

    init(_ alerts: [ServiceAlert]) {
        self.alerts = alerts
        title = alerts.count == 1 ? "1 alert" : "\(alerts.count) alerts"
    }

    var body: some View {
        if !alerts.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                FoldButton(title: title, symbol: "exclamationmark.triangle", isOpen: $isOpen)
                if isOpen {
                    ForEach(alerts) { AlertRow(alert: $0) }
                }
            }
        }
    }
}

/// A line that opens what's under it
struct FoldButton: View {
    let title: String
    var symbol: String?
    @Binding var isOpen: Bool

    var body: some View {
        Button {
            withAnimation(.snappy) { isOpen.toggle() }
        } label: {
            HStack(spacing: 10) {
                if let symbol { Image(systemName: symbol) }
                Ticking(title)
                Spacer(minLength: 0)
                Image(systemName: "chevron.down").imageScale(.small).rotationEffect(.degrees(isOpen ? 180 : 0))
            }
            .font(.subheadline)
            .foregroundStyle(Palette.quiet)
            .multilineTextAlignment(.leading)
            .frame(minHeight: 44)
        }
        .buttonStyle(.pressable)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue(isOpen ? "Expanded" : "Collapsed")
        .accessibilityAddTraits(.isButton)
    }
}

/// One alert, in the railroad's own words
struct AlertRow: View {
    let alert: ServiceAlert

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(alert.title).font(.subheadline.weight(.semibold))
            if !alert.text.isEmpty {
                Text(alert.text).font(.subheadline).foregroundStyle(Palette.quiet)
            }
            if let url = alert.url {
                Link("More about this", destination: url).font(.subheadline.weight(.medium)).underline().frame(minHeight: 44)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 14)
        .overlay(alignment: .top) { Rectangle().fill(Palette.hairline).frame(height: 1) }
    }
}

/// What Metra and CTA say about their service, a railroad at a time
struct AlertsScreen: View {
    @Environment(Rail.self) private var rail
    @State private var agency = Agency.metra

    private var live: Live<AlertList> { agency == .metra ? rail.metraAlerts : rail.lAlerts }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Segments("Railroad", [Agency.metra, .cta], selection: $agency) { $0 == .metra ? "Metra" : "The L" }
                list
            }
            .gutter()
            .padding(.vertical, 12)
        }
        .navigationTitle("Alerts")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await live.refresh() }
    }

    @ViewBuilder private var list: some View {
        if let answer = live.answer {
            if answer.alerts.isEmpty {
                Notice(
                    symbol: "checkmark.circle", title: "No alerts",
                    message: answer.isLive ? "Nothing to report right now." : "Alerts aren’t available right now."
                )
            } else {
                LazyVStack(spacing: 0) {
                    ForEach(answer.alerts) { AlertRow(alert: $0) }
                }
            }
        } else if let error = live.error {
            Notice(error) { Task { await live.refresh() } }
        } else {
            LoadingRows()
        }
    }
}
