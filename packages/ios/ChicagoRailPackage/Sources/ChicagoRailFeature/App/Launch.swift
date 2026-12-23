import ChicagoRailFixtures
import ChicagoRailKit
import Foundation

/// How the app was started. Normally with the real API, clock and memory; UI tests start it with
/// `-fixtures YES` for recorded answers from one moment and an empty memory, and with these:
///
/// - `-offline YES`: nothing answers
/// - `-open <link>`: as if the link had been tapped
/// - `-appearance dark`: the setting itself, which is a user default
@MainActor
struct Launch {
    let api: RailAPI
    let recents: Recents
    let locator: Locator
    let link: RailLink?

    static func fromArguments() -> Launch {
        let arguments = UserDefaults.standard
        guard arguments.bool(forKey: "fixtures") else {
            let answers = AnswerFiles(folder: "answers")
            Task.detached(priority: .background) { answers.removeOlder(than: 24 * 60 * 60) }
            return Launch(api: RailAPI(cache: answers), recents: .shared(), locator: Locator(), link: nil)
        }
        return Launch(
            api: RailAPI(transport: FixtureTransport(isOffline: arguments.bool(forKey: "offline")), clock: Fixtures.clock),
            recents: Recents(nil),
            // Downtown, by Union Station
            locator: Locator(fixed: Coordinate(latitude: 41.8790, longitude: -87.6390)),
            link: arguments.string(forKey: "open").flatMap(URL.init(string:)).flatMap(RailLink.init)
        )
    }
}
