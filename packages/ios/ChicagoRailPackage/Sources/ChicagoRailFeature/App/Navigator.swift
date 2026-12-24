import ChicagoRailKit
import Observation
import SwiftUI

/// Something to open in the sheet
enum Screen: Hashable {
    case station(String, day: ServiceDay? = nil)
    /// Either end can still be open: then it asks
    case trip(from: String?, to: String?, day: ServiceDay? = nil)
    /// Without a day, its current run
    case train(String, day: ServiceDay?)
    case nearby, liveTrains, alerts

    static func train(_ run: RunID) -> Screen { .train(run.tripID, day: run.day) }

    init(_ link: RailLink) {
        self = switch link {
        case .station(let id, let day): .station(id, day: day)
        case .trip(let from, let to, let day): .trip(from: from, to: to, day: day)
        case .train(let id, let day): .train(id, day: day)
        }
    }
}

/// Where the rider is in the app: what's open, how tall the sheet stands, and what the map should look at.
@MainActor
@Observable
final class Navigator {
    var path: [Screen] = []
    var height = SheetHeight.half
    var isSearching = false {
        didSet {
            if isSearching { height = .full } else if oldValue, height == .full { height = .half }
        }
    }
    /// The train that was opened last, once it has loaded: the map shows its run
    var shownTrain: TrainRun?
    /// The ends of the trip that was opened last, which can change without opening another
    var shownTrip: [String] = []

    /// Where the rider gets on and off the train that's open, if they came to it from a station or trip
    var ride: (from: String?, to: String?) {
        switch path.dropLast().last {
        case .station(let id, _): (id, nil)
        case .trip: (shownTrip.first, shownTrip.last)
        default: (nil, nil)
        }
    }

    /// Opens something on top of what's there. A train opened from another, on the map, takes its place, so that Back
    /// goes to what the first was opened from however many were looked at.
    func open(_ screen: Screen) {
        isSearching = false
        if height == .low { height = .half }
        showEnds(of: screen)
        if case .train = screen, case .train = path.last { path.removeLast() }
        if path.last != screen { path.append(screen) }
    }

    /// Opens a link, which isn't a step further into what was open
    func start(_ screen: Screen) {
        isSearching = false
        height = .half
        showEnds(of: screen)
        path = [screen]
    }

    /// Before the screen itself says so, or the map would set off to the last trip's
    private func showEnds(of screen: Screen) {
        if case .trip(let from, let to, _) = screen { shownTrip = [from, to].compactMap(\.self) }
    }
}

enum SheetHeight: CaseIterable {
    /// Only its top, to see the map
    case low
    case half, full

    static let lowPoints = 92.0
    static let halfFraction = 0.52

    var detent: PresentationDetent {
        switch self {
        case .low: .height(Self.lowPoints)
        case .half: .fraction(Self.halfFraction)
        case .full: .large
        }
    }
}
