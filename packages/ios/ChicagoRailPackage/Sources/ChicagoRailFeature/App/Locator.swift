import ChicagoRailKit
import CoreLocation
import Observation

/// Where the rider is, asked for only when they tap for it. One position is enough to list stations nearby.
@MainActor
@Observable
final class Locator {
    enum State: Equatable {
        case notAsked, finding, denied
        case found(Coordinate)
    }

    private(set) var state = State.notAsked
    @ObservationIgnored private let fixed: Coordinate?

    /// `fixed`: always there, without asking, for UI tests
    init(fixed: Coordinate? = nil) {
        self.fixed = fixed
    }

    var coordinate: Coordinate? {
        if case .found(let coordinate) = state { coordinate } else { nil }
    }

    /// The rider said yes before, so it needn't be asked
    private var isAllowed: Bool {
        [.authorizedWhenInUse, .authorizedAlways].contains(CLLocationManager().authorizationStatus)
    }

    /// Looks again, for when the app comes back, if the rider has allowed it
    func update() async {
        if fixed == nil, isAllowed { await find() }
    }

    /// Asks for permission if it has to, then finds the rider once
    func find() async {
        if let fixed {
            state = .found(fixed)
            return
        }
        let before = state
        if coordinate == nil { state = .finding }
        let session = CLServiceSession(authorization: .whenInUse)
        defer { session.invalidate() }
        do {
            for try await update in CLLocationUpdate.liveUpdates() {
                if update.authorizationDenied || update.authorizationDeniedGlobally {
                    state = .denied
                    return
                }
                if let place = update.location?.coordinate {
                    state = .found(Coordinate(latitude: place.latitude, longitude: place.longitude))
                    return
                }
            }
        } catch {}
        // Given up, or cancelled, before there was an answer
        if state == .finding { state = before }
    }
}
