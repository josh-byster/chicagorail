import ChicagoRailKit
import SwiftUI

/// The start page: search, and a line for each of the other ways in
struct HomeScreen: View {
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator
    @State private var query = ""
    @State private var showsSettings = false
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        ScrollView {
            Group {
                if navigator.isSearching {
                    SearchResults(query: query)
                } else {
                    start
                }
            }
            .gutter()
            .padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.immediately)
        .safeAreaInset(edge: .top, spacing: 0) {
            SearchHeader(query: $query, showsSettings: $showsSettings)
        }
        .background(Palette.panel)
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await rail.metraTrains.refresh() }
        // A link was opened
        .onChange(of: navigator.path) { showsSettings = false }
        .sheet(isPresented: $showsSettings) {
            SettingsScreen().presentationBackground(Palette.panel)
        }
    }

    private var start: some View {
        VStack(alignment: .leading, spacing: 20) {
            WaysIn()
            if width == .regular {
                // An iPad's panel has the height for them
                VStack(alignment: .leading, spacing: 4) {
                    SectionTitle(title: "Live trains")
                    LiveTrains()
                }
            } else if let error = rail.metraTrains.error, rail.metraTrains.answer == nil {
                Notice(error) { Task { await rail.metraTrains.refresh() } }
            }
            Text("Data from Metra and CTA. Not affiliated with either.")
                .font(.footnote)
                .foregroundStyle(Palette.quiet)
        }
        .padding(.top, 4)
    }
}

/// Finding a station, always at the top of the sheet, however low it stands
private struct SearchHeader: View {
    @Binding var query: String
    @Binding var showsSettings: Bool
    @Environment(Navigator.self) private var navigator
    @FocusState private var isTyping: Bool

    var body: some View {
        HStack(spacing: 10) {
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass").foregroundStyle(Palette.quiet).accessibilityHidden(true)
                TextField("", text: $query, prompt: Text("Station, train or line").foregroundStyle(Palette.quiet))
                    .focused($isTyping)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.words)
                    .submitLabel(.search)
                    .accessibilityLabel("Find a station, train or line")
            }
            .fontWeight(.medium)
            .padding(.horizontal, 16)
            .frame(minHeight: 48)
            .background(Palette.card, in: .capsule)
            .contentShape(.capsule)
            .onTapGesture { isTyping = true }

            Button {
                if navigator.isSearching { navigator.isSearching = false } else { showsSettings = true }
            } label: {
                Image(systemName: navigator.isSearching ? "xmark" : "gearshape")
                    .fontWeight(.medium)
                    .contentTransition(.symbolEffect(.replace))
                    .frame(width: 48, height: 48)
                    .background(Palette.card, in: .circle)
            }
            .buttonStyle(.pressable)
            .accessibilityLabel(navigator.isSearching ? "Cancel search" : "Settings")
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .gutter()
        .padding(.top, 24)
        .padding(.bottom, 12)
        .background(Palette.panel)
        .onChange(of: isTyping) { if isTyping { navigator.isSearching = true } }
        .onChange(of: navigator.isSearching) {
            guard !navigator.isSearching else { return }
            isTyping = false
            query = ""
        }
    }
}

/// The ways in besides search, a line each: the map above already shows the trains
private struct WaysIn: View {
    @ScaledMetric private var iconWidth = 26
    @Environment(Rail.self) private var rail
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        VStack(spacing: 0) {
            row(.trip(from: nil, to: nil), "Plan a trip", symbol: "arrow.triangle.swap")
            row(.nearby, "Stations near me", symbol: "location")
            if width == .compact, let trains = rail.metraTrains.answer?.vehicles.count, trains > 0 {
                row(.liveTrains, "Live trains", symbol: "tram", note: "\(trains)")
            }
            if alerts > 0 {
                let changed = rail.metraAlerts.answer?.trainChanges ?? 0
                row(
                    .alerts, "Alerts", symbol: "exclamationmark.triangle",
                    note: changed == 0 ? "\(alerts)" : changed == 1 ? "1 train changed" : "\(changed) trains changed"
                )
            }
        }
        .animation(.snappy, value: alerts)
        .animation(.snappy, value: rail.metraTrains.answer == nil)
    }

    private var alerts: Int {
        (rail.metraAlerts.answer?.alerts.count ?? 0) + (rail.lAlerts.answer?.alerts.count ?? 0)
    }

    private func row(_ screen: Screen, _ title: String, symbol: String, note: String? = nil) -> some View {
        NavigationLink(value: screen) {
            HStack(spacing: 14) {
                Image(systemName: symbol).fontWeight(.medium).frame(width: iconWidth)
                Sides {
                    Text(title).fontWeight(.medium)
                } trailing: {
                    if let note { Ticking(note).font(.subheadline).foregroundStyle(Palette.quiet) }
                }
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Palette.quiet)
            }
            .multilineTextAlignment(.leading)
            .padding(.vertical, 6)
            .frame(minHeight: 56)
        }
        .buttonStyle(.pressable)
        .accessibilityElement(children: .combine)
        .accessibilityLabel([title, note].compactMap(\.self).joined(separator: ", "))
    }
}
