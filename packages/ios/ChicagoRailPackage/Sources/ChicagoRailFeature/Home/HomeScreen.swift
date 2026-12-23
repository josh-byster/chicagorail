import ChicagoRailKit
import SwiftUI

/// The start page: the rider's own trains first, then ways to find another, then what's running now
struct HomeScreen: View {
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator
    @State private var query = ""
    @State private var showsSettings = false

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
        .sheet(isPresented: $showsSettings) {
            SettingsScreen().presentationBackground(Palette.panel)
        }
    }

    private var start: some View {
        VStack(alignment: .leading, spacing: 20) {
            YourTrains()
            WaysIn()
            Nearby()
            LiveNow()
            AlertsLink()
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

/// Planning a trip and finding stations nearby, side by side
private struct WaysIn: View {
    @Environment(Rail.self) private var rail
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 10)) : AnyLayout(HStackLayout(spacing: 10))
        layout {
            NavigationLink(value: Screen.trip(from: nil, to: nil)) {
                tile("Plan a trip", symbol: "arrow.triangle.swap")
            }
            if rail.locator.coordinate == nil {
                Button {
                    Task { await rail.locator.find() }
                } label: {
                    tile("Near me", symbol: rail.locator.state == .denied ? "location.slash" : "location")
                }
                .disabled(rail.locator.state == .finding)
                .accessibilityLabel("Stations near me")
            }
        }
        .buttonStyle(.pressable)
    }

    private func tile(_ title: String, symbol: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: symbol)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Palette.panel)
                .frame(width: 34, height: 34)
                .background(Palette.ink, in: .circle)
            Text(title).font(.callout.weight(.semibold))
        }
        .card(14)
    }
}

/// Stations around the rider, once they've asked for them
private struct Nearby: View {
    @Environment(Rail.self) private var rail
    @Environment(\.openURL) private var openURL
    @State private var stations = Live<[Station]>()

    private static let shown = 3

    var body: some View {
        switch rail.locator.state {
        case .notAsked, .finding:
            EmptyView()
        case .denied:
            Notice(
                symbol: "location.slash", title: "Location is off",
                message: "Allow it in Settings to see the stations around you.", actionName: "Open Settings"
            ) {
                if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
            }
        case .found(let place):
            VStack(alignment: .leading, spacing: 2) {
                SectionTitle(title: "Near you")
                if let found = stations.answer {
                    ForEach(found) { StationNextRow(station: SavedStation($0), distance: $0.distanceMeters) }
                } else if stations.error != nil {
                    Text("Couldn’t look up stations near you.").font(.subheadline).foregroundStyle(Palette.quiet)
                } else {
                    LoadingRows(count: Self.shown)
                }
            }
            .keeping(stations, "\(place.latitude),\(place.longitude)", every: .seconds(600)) { [api = rail.api] in
                try await api.stations(near: place, limit: Self.shown)
            }
        }
    }
}

/// How many alerts there are, and how many are about particular trains
private struct AlertsLink: View {
    @Environment(Rail.self) private var rail

    var body: some View {
        let changed = rail.metraAlerts.answer?.trainChanges ?? 0
        let count = (rail.metraAlerts.answer?.alerts.count ?? 0) + (rail.lAlerts.answer?.alerts.count ?? 0)
        if count > 0 {
            NavigationLink(value: Screen.alerts) {
                HStack(spacing: 10) {
                    Image(systemName: "exclamationmark.triangle").foregroundStyle(Palette.quiet)
                    Text(count == 1 ? "1 alert" : "\(count) alerts").fontWeight(.medium)
                    Spacer()
                    if changed > 0 {
                        Text(changed == 1 ? "1 train changed" : "\(changed) trains changed")
                            .fontWeight(.medium)
                            .foregroundStyle(Palette.warning)
                    }
                    Image(systemName: "chevron.right").imageScale(.small).foregroundStyle(Palette.quiet)
                }
                .font(.subheadline)
                .card()
            }
            .buttonStyle(.pressable)
        }
    }
}
