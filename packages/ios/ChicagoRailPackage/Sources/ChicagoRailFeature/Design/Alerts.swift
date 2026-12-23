import ChicagoRailKit
import SwiftUI

/// Alerts folded into one row, which opens where it is
struct AlertsCard: View {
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
                Button {
                    withAnimation(.snappy) { isOpen.toggle() }
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: "exclamationmark.triangle").foregroundStyle(Palette.quiet)
                        Text(title).fontWeight(.medium)
                        Spacer()
                        Image(systemName: "chevron.down")
                            .imageScale(.small)
                            .foregroundStyle(Palette.quiet)
                            .rotationEffect(.degrees(isOpen ? 180 : 0))
                    }
                    .font(.subheadline)
                    .frame(minHeight: 48)
                }
                .buttonStyle(.pressable)
                .accessibilityValue(isOpen ? "Open" : "Closed")
                if isOpen {
                    ForEach(alerts) { AlertRow(alert: $0) }
                }
            }
            .padding(.horizontal, 16)
            .background(Palette.card, in: .rect(cornerRadius: 20))
        }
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
                Picker("Railroad", selection: $agency) {
                    Text("Metra").tag(Agency.metra)
                    Text("The L").tag(Agency.cta)
                }
                .pickerStyle(.segmented)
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
