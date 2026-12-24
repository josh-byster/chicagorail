import ChicagoRailKit
import SwiftUI
import WidgetKit

/// The app: a live map, with everything else in a sheet over it, or beside it where there's room.
public struct RootView: View {
    @State private var rail: Rail
    @State private var navigator = Navigator()
    @AppStorage(Appearance.key) private var appearance = Appearance.system
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.verticalSizeClass) private var height
    @Environment(\.scenePhase) private var phase
    private let link: RailLink?

    public init() {
        let launch = Launch.fromArguments()
        link = launch.link
        _rail = State(initialValue: Rail(launch))
    }

    /// An iPad, or a phone on its side
    private var hasSidePanel: Bool { width == .regular || height == .compact }

    public var body: some View {
        ZStack(alignment: .topLeading) {
            MapScreen(panelWidth: hasSidePanel ? SidePanel.width + 2 * SidePanel.gap : nil)
            if hasSidePanel { SidePanel() }
        }
        .sheet(isPresented: .constant(!hasSidePanel)) {
            Panel()
                .presentationDetents(Set(SheetHeight.allCases.map(\.detent)), selection: detent)
                .presentationBackgroundInteraction(.enabled(upThrough: SheetHeight.half.detent))
                .presentationBackground(Palette.panel)
                .presentationDragIndicator(.visible)
                .interactiveDismissDisabled()
        }
        .environment(rail)
        .environment(navigator)
        .onOpenURL { url in
            if let link = RailLink(url) { navigator.start(Screen(link)) }
        }
        .onAppear {
            appearance.apply()
            if let link { navigator.start(Screen(link)) }
        }
        .onChange(of: appearance) { appearance.apply() }
        .onChange(of: phase) { if phase == .background { BackgroundRefresh.schedule() } }
        .task(id: phase == .background) {
            // Nothing is asked for while the app is out of sight
            guard phase != .background else { return }
            // Widgets have only so many refreshes a day, but not counting those asked for from here
            WidgetCenter.shared.reloadAllTimelines()
            async let place: Void = rail.locator.update()
            async let followed: Void = rail.follower.refresh()
            await rail.keepCurrent()
            _ = await (place, followed)
        }
    }

    private var detent: Binding<PresentationDetent> {
        Binding {
            navigator.height.detent
        } set: { detent in
            navigator.height = SheetHeight.allCases.first { $0.detent == detent } ?? .half
        }
    }
}

/// The panel beside the map
private struct SidePanel: View {
    static let width = 380.0
    static let gap = 10.0

    var body: some View {
        Panel()
            .background(Palette.panel)
            .clipShape(.rect(cornerRadius: 24))
            .overlay { RoundedRectangle(cornerRadius: 24).strokeBorder(Palette.hairline) }
            .frame(width: Self.width)
            .padding(Self.gap)
    }
}

/// Everything but the map: the start page, and whatever is opened from it
private struct Panel: View {
    @Environment(Navigator.self) private var navigator

    var body: some View {
        @Bindable var navigator = navigator
        NavigationStack(path: $navigator.path) {
            HomeScreen()
                .navigationDestination(for: Screen.self) { screen in
                    destination(screen)
                        .background(Palette.panel)
                        // Solid, so what scrolls under it is gone rather than blurred
                        .toolbarBackground(Palette.panel, for: .navigationBar)
                        .toolbarBackground(.visible, for: .navigationBar)
                }
        }
        .tint(Palette.ink)
    }

    @ViewBuilder private func destination(_ screen: Screen) -> some View {
        switch screen {
        case .station(let id, let day): StationScreen(id: id, day: day)
        case .trip(let from, let to, let day): TripScreen(from: from, to: to, day: day)
        case .train(let id, let day): TrainScreen(tripID: id, day: day).id(screen) // One can take another's place
        case .nearby: NearbyScreen()
        case .liveTrains: LiveTrainsScreen()
        case .alerts: AlertsScreen()
        }
    }
}

enum Appearance: String, CaseIterable {
    case system, light, dark

    static let key = "appearance"

    var name: String { rawValue.capitalized }

    /// On the windows themselves: `preferredColorScheme` doesn't reach a sheet that's already open
    @MainActor func apply() {
        let style: UIUserInterfaceStyle = switch self {
        case .system: .unspecified
        case .light: .light
        case .dark: .dark
        }
        for scene in UIApplication.shared.connectedScenes {
            for window in (scene as? UIWindowScene)?.windows ?? [] { window.overrideUserInterfaceStyle = style }
        }
    }
}
