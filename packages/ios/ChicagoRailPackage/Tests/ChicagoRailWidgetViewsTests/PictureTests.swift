import ChicagoRailFixtures
import ChicagoRailKit
@testable import ChicagoRailWidgetViews
import SwiftUI
import WidgetKit
import XCTest

/// Pictures of every widget and Live Activity, attached to the test results to be looked at: neither can be reached
/// by a UI test. They fail only if something can't be drawn.
@MainActor
final class PictureTests: XCTestCase {
    private let naperville = GlancePlace.station(GlanceStation(id: "NAPERVILLE", name: "Naperville"))
    private let clarkLake = GlancePlace.station(GlanceStation(id: "40380", name: "Clark/Lake"))
    private let belmont = GlancePlace.station(GlanceStation(id: "41320", name: "Belmont (Red, Brown & Purple)"))
    private let unionStation = GlancePlace.station(GlanceStation(id: "CUS", name: "Chicago Union Station"))
    private let home = GlancePlace.trip(
        from: GlanceStation(id: "CUS", name: "Chicago Union Station"), to: GlanceStation(id: "NAPERVILLE", name: "Naperville")
    )
    private let airport = GlancePlace.trip(
        from: GlanceStation(id: "40890", name: "O'Hare"), to: GlanceStation(id: "40380", name: "Clark/Lake")
    )

    // MARK: Widgets

    func testStationWidgets() async {
        for scene in Scene.allCases {
            picture("station-metra-\(scene)", scene, [
                [await widget(naperville, .systemSmall), await widget(unionStation, .systemSmall)],
                [await widget(naperville, .systemMedium)],
                [await widget(naperville, .systemLarge)],
            ])
            picture("station-l-\(scene)", scene, [
                [await widget(clarkLake, .systemSmall), await widget(belmont, .systemSmall)],
                [await widget(clarkLake, .systemMedium)],
                [await widget(clarkLake, .systemLarge)],
            ])
        }
    }

    func testTripWidgets() async {
        for scene in Scene.allCases {
            picture("trip-\(scene)", scene, [
                [await widget(home, .systemSmall), await widget(airport, .systemSmall)],
                [await widget(home, .systemMedium)],
                // The 5:20 is canceled, and it's the next
                [await widget(home, .systemSmall, minutes: 6), await widget(home, .systemSmall, minutes: 40)],
                [await widget(home, .systemMedium, minutes: 6)],
            ])
        }
    }

    func testWidgetsWithLittleToSay() async {
        picture("stale-and-empty", .light, [
            [await widget(naperville, .systemSmall, minutes: 30), await widget(home, .systemSmall, minutes: 30, isOffline: true)],
            [await widget(naperville, .systemMedium, minutes: 30, isOffline: true)],
            [await widget(clarkLake, .systemMedium, minutes: 88)],
            [await widget(nil, .systemSmall), await widget(nil, .systemMedium)],
            [await widget(home, .systemSmall, isOffline: true), await widget(home, .systemMedium, isOffline: true)],
        ])
    }

    func testLargeText() async {
        for size in [DynamicTypeSize.xxxLarge, .accessibility3] {
            picture("large-text-\(size)", .dark, textSize: size, [
                [await widget(naperville, .systemSmall), await widget(home, .systemSmall)],
                [await widget(naperville, .systemMedium)],
                [await widget(home, .systemMedium)],
                [await widget(clarkLake, .systemLarge)],
            ])
        }
    }

    func testGallery() {
        let now = Fixtures.now
        func sample(_ kind: GlanceWidgetView.Kind, _ family: WidgetFamily) -> AnyView {
            let glance = kind.sample(now: now)
            let content = GlanceEntry.Content.trains(glance.moment(at: now, showing: kind.choice(family)), isOffline: false)
            return framed(kind, GlanceEntry(date: now, place: glance.place, content: content), family)
        }
        picture("gallery", .light, [
            [sample(.station, .systemSmall), sample(.trip, .systemSmall)],
            [sample(.station, .systemMedium)], [sample(.trip, .systemMedium)], [sample(.station, .systemLarge)],
        ])
    }

    func testLockScreenWidgets() async {
        picture("lock-screen", .tinted, [
            [await widget(naperville, .accessoryCircular), await widget(clarkLake, .accessoryCircular),
             await widget(home, .accessoryCircular, minutes: 200), await widget(nil, .accessoryCircular)],
            [await widget(naperville, .accessoryRectangular), await widget(clarkLake, .accessoryRectangular)],
            [await widget(home, .accessoryRectangular), await widget(home, .accessoryRectangular, minutes: 6)],
            [await widget(airport, .accessoryRectangular, minutes: 30, isOffline: true), await widget(nil, .accessoryRectangular)],
            [await widget(home, .accessoryInline)],
            [await widget(clarkLake, .accessoryInline)],
        ])
    }

    // MARK: Live Activities

    func testLiveActivities() async throws {
        let trains = [
            ("waiting", try await followed(Fixtures.nextTrain, from: "CUS", to: "NAPERVILLE")),
            ("late", try await followed(Fixtures.lateTrain, from: "NAPERVILLE", to: "AURORA")),
            ("riding", try await followed(Fixtures.earlyTrain)),
            ("l", try await followed(Fixtures.blueLineTrains[0])),
            ("canceled", try await followed(Fixtures.canceledTrain, from: "CUS", to: "NAPERVILLE")),
        ]
        for (name, (train, state)) in trains {
            let fresh = train.moment(state, now: Date(), isStale: false)
            let stale = train.moment(state, now: Date(), isStale: true)
            let compact = HStack {
                FollowedTrainIslandLine(train)
                Color.clear.frame(width: 110, height: 37)
                FollowedTrainIslandWait(train, fresh)
            }
            picture("live-activity-\(name)", .light, [
                [card(train, fresh), AnyView(card(train, fresh).environment(\.colorScheme, .dark))],
                [card(train, stale), AnyView(card(train, stale).environment(\.colorScheme, .dark))],
                [island(train, fresh)],
                [onIsland(compact.padding(.horizontal, 6)),
                 onIsland(FollowedTrainIslandWait(train, fresh, isAlone: true).frame(width: 37, height: 37))],
            ])
        }
    }

    private func card(_ train: FollowedTrain, _ moment: FollowedTrainMoment) -> AnyView {
        AnyView(
            FollowedTrainCard(train, moment) { RefreshGlyph() }
                .frame(width: 370)
                .fixedSize(horizontal: false, vertical: true)
                .background(Color.surface, in: .rect(cornerRadius: 26))
                .overlay(alignment: .topTrailing) { tallest }
        )
    }

    private func onIsland(_ content: some View) -> AnyView {
        AnyView(content.foregroundStyle(.white).background(.black, in: .capsule).environment(\.colorScheme, .dark))
    }

    /// Laid out much as the system does
    private func island(_ train: FollowedTrain, _ moment: FollowedTrainMoment) -> AnyView {
        AnyView(
            VStack(spacing: 8) {
                HStack {
                    FollowedTrainTitle(train)
                    Spacer()
                    FollowedTrainStatus(moment)
                    RefreshGlyph()
                }
                FollowedTrainRide(train, moment, size: 38)
            }
            .foregroundStyle(.white)
            .padding(18)
            .frame(width: 370)
            .fixedSize(horizontal: false, vertical: true)
            .background(.black, in: .rect(cornerRadius: 42))
            .overlay(alignment: .topTrailing) { tallest }
            .environment(\.colorScheme, .dark)
        )
    }

    /// The system cuts off anything taller
    private var tallest: some View {
        Color.red.frame(width: 2, height: 160).offset(x: 6)
    }

    /// Timers run on the real clock, so the recorded train is moved to now
    private func followed(
        _ id: RunID, from: String? = nil, to: String? = nil
    ) async throws -> (FollowedTrain, FollowedTrain.State) {
        let run = try await RailAPI(transport: NowTransport()).train(id)
        func stop(_ id: String?) -> TrainStop? { id.flatMap { id in run.stops.first { $0.station.id == id } } }
        let train = FollowedTrain(run, boarding: stop(from), exiting: stop(to))
        return (train, try XCTUnwrap(train.state(run, now: Date())))
    }

    // MARK: -

    private enum Scene: CaseIterable { case light, dark, tinted }

    /// A widget as it is some minutes after its last answer
    private func widget(
        _ place: GlancePlace?, _ family: WidgetFamily, minutes: Double = 0, isOffline: Bool = false
    ) async -> AnyView {
        let kind: GlanceWidgetView.Kind = if case .trip = place { .trip } else { .station }
        let cache = MemoryCache()
        let choice = kind.choice(family)
        var timeline = await GlanceLoader(api: RailAPI(transport: FixtureTransport(), clock: Fixtures.clock), cache: cache)
            .timeline(for: place, showing: choice)
        let date = Fixtures.now.addingTimeInterval(minutes * 60)
        if isOffline {
            // With no time gone by, there was never an answer to keep
            timeline = await GlanceLoader(
                api: RailAPI(transport: FixtureTransport(isOffline: true), clock: .fixed(date)),
                cache: minutes == 0 ? MemoryCache() : cache
            ).timeline(for: place, showing: choice)
        }
        return framed(kind, timeline.entries.last { $0.date <= date } ?? timeline.entries[0], family)
    }

    /// At its size on an iPhone 16 Pro
    private func framed(_ kind: GlanceWidgetView.Kind, _ entry: GlanceEntry, _ family: WidgetFamily) -> AnyView {
        let content = GlanceContent(kind: kind, entry: entry, family: family)
        switch family {
        case .systemSmall: return AnyView(content.modifier(HomeScreen(width: 158, height: 158)))
        case .systemMedium: return AnyView(content.modifier(HomeScreen(width: 338, height: 158)))
        case .systemLarge: return AnyView(content.modifier(HomeScreen(width: 338, height: 354)))
        case .accessoryCircular:
            return AnyView(content.frame(width: 72, height: 72).background(.white.opacity(0.12), in: .circle))
        case .accessoryRectangular: return AnyView(content.frame(width: 160, height: 72))
        default: return AnyView(content.frame(width: 240, height: 24))
        }
    }

    private struct HomeScreen: ViewModifier {
        let width, height: CGFloat
        @Environment(\.look) private var look

        func body(content: Content) -> some View {
            content
                .frame(width: width, height: height)
                .background(look == .color ? Color.surface : Color.white.opacity(0.1))
                .clipShape(.rect(cornerRadius: 24, style: .continuous))
        }
    }

    private func picture(_ name: String, _ scene: Scene, textSize: DynamicTypeSize = .large, _ rows: [[AnyView]]) {
        let wallpaper = switch scene {
        case .light: Color(hex: 0xC9D3DB)
        case .dark: Color.black
        case .tinted: Color(hex: 0x33475B)
        }
        let sheet = VStack(alignment: .leading, spacing: 20) {
            ForEach(rows.indices, id: \.self) { row in
                HStack(spacing: 22) { ForEach(rows[row].indices, id: \.self) { rows[row][$0] } }
            }
        }
        .padding(24)
        .background(wallpaper)
        .environment(\.look, scene == .tinted ? .tinted : .color)
        .environment(\.colorScheme, scene == .light ? .light : .dark)
        .environment(\.dynamicTypeSize, textSize)
        .environment(\.isPicture, true)

        let renderer = ImageRenderer(content: sheet)
        renderer.scale = 2
        guard let image = renderer.uiImage else { return XCTFail("\(name) can't be drawn") }
        let attachment = XCTAttachment(image: image)
        attachment.name = "widgets-\(name)"
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}

/// The recorded answers with their times moved so that they're from now.
private struct NowTransport: Transport {
    func get(_ url: URL) async throws -> TransportResponse {
        let answer = try await FixtureTransport().get(url)
        let shift = (Date().timeIntervalSince(Fixtures.now) / 60).rounded(.down) * 60
        let text = String(decoding: answer.body, as: UTF8.self)
            .replacing(#/\d{4}-\d\d-\d\dT[\d:]+(\.\d+)?(Z|[+-]\d\d:\d\d)/#) { match in
                let date = try? Date(String(match.output.0), strategy: .iso8601)
                return date.map { $0.addingTimeInterval(shift).formatted(.iso8601) } ?? String(match.output.0)
            }
        return TransportResponse(status: answer.status, body: Data(text.utf8))
    }
}

private final class MemoryCache: GlanceCache, @unchecked Sendable {
    private let lock = NSLock()
    private var values: [String: Data] = [:]

    func data(forKey key: String) -> Data? { lock.withLock { values[key] } }
    func set(_ data: Data, forKey key: String) { lock.withLock { values[key] = data } }
}
