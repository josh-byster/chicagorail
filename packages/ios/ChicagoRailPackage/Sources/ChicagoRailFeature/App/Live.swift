import ChicagoRailKit
import SwiftUI

extension View {
    /// Keeps `live` answered while this view is on screen
    func keeping<Answer>(
        _ live: Live<Answer>, _ key: String, every interval: Duration = RailAPI.Refresh.times,
        _ question: @escaping Live<Answer>.Question
    ) -> some View {
        modifier(Keeping(live: live, key: key, interval: interval, question: question))
    }
}

private struct Keeping<Answer: Sendable>: ViewModifier {
    let live: Live<Answer>
    let key: String
    let interval: Duration
    let question: Live<Answer>.Question
    @Environment(Rail.self) private var rail

    func body(content: Content) -> some View {
        content.task(id: "\(key) \(live.attempt)") { await live.keep(key, every: interval, from: rail.api, question) }
    }
}
