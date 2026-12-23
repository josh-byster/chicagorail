import Foundation

/// What a widget shows from a moment on.
public struct GlanceEntry: Hashable, Sendable {
    public let date: Date
    /// Nil until something is saved or picked
    public let place: GlancePlace?
    public let content: Content

    public init(date: Date, place: GlancePlace?, content: Content) {
        self.date = date
        self.place = place
        self.content = content
    }

    public enum Content: Hashable, Sendable {
        case trains(GlanceMoment, isOffline: Bool)
        /// Nothing left today, or tomorrow
        case noTrains
        /// Nothing to show, and why
        case problem(RailError)
        case nothingPicked
    }
}

/// Everything a widget shows until it asks again.
///
/// Drawing costs nothing against a widget's daily budget; asking does (WidgetKit allows some 40 to 70 a day). So
/// waits are counted down ahead of time, with an entry each time one changes, and the API is asked again every
/// 20 minutes while a train is near, less often when none is, and hardly at night: see `refreshAt`.
public struct GlanceTimeline: Sendable {
    /// In order; never empty
    public let entries: [GlanceEntry]
    /// When to ask again. WidgetKit may take longer, so the last entry holds however long that is.
    public let refreshAt: Date

    /// Entries for this long. Then waits stop and only clock times are left, which can't go wrong.
    static let length: TimeInterval = 90 * 60
    /// Changes this close together are shown as one, by the later: a wait may read a little short, never long
    static let together: TimeInterval = 30

    /// `problem`: why `glance` is an older answer, or missing
    public init(
        _ glance: Glance?, problem: RailError? = nil, place: GlancePlace, now: Date, showing choice: GlanceChoice
    ) {
        guard let glance else {
            entries = [GlanceEntry(date: now, place: place, content: problem.map { .problem($0) } ?? .noTrains)]
            refreshAt = now.addingTimeInterval(Self.retry)
            return
        }
        // While there are still enough trains known for every row, which at Clark/Lake at rush hour isn't that long
        let known = glance.isCut ? glance.trains.last?.timing.expected.addingTimeInterval(-10 * 60) : nil
        let end = max(now.addingTimeInterval(1), min(now.addingTimeInterval(Self.length), known ?? .distantFuture))
        var entries: [GlanceEntry] = []
        func add(_ date: Date, by moment: GlanceMoment) {
            let content: GlanceEntry.Content = moment.rows.isEmpty && moment.missed == nil
                ? .noTrains : .trains(moment, isOffline: problem == .offline)
            if entries.last?.content != content {
                entries.append(GlanceEntry(date: date, place: place, content: content))
            }
        }

        add(now, by: glance.moment(at: now, showing: choice))
        var changes = Self.changes(glance, from: now, to: end)[...]
        while let first = changes.first {
            let last = changes.prefix { $0 <= first.addingTimeInterval(Self.together) }.last ?? first
            changes = changes.drop { $0 <= last }
            add(first, by: glance.moment(at: last, showing: choice))
        }
        add(end, by: glance.moment(at: end, showing: choice, settled: true))
        self.entries = entries
        refreshAt = problem == nil ? Self.refresh(glance, now: now) : now.addingTimeInterval(Self.retry)
    }

    /// The app reloads widgets when something is saved, so there's nothing to come back for
    init(nothingPickedAt now: Date) {
        entries = [GlanceEntry(date: now, place: nil, content: .nothingPicked)]
        refreshAt = .distantFuture
    }

    /// Every moment something about these trains reads differently, in order
    private static func changes(_ glance: Glance, from now: Date, to end: Date) -> [Date] {
        var dates: Set<Date> = [
            glance.generatedAt.addingTimeInterval(Glance.freshFor),
            glance.generatedAt.addingTimeInterval(Glance.liveWordLasts),
            // "Tomorrow" becomes today
            ChicagoTime.calendar.startOfDay(for: end),
        ]
        for train in glance.trains {
            // By its timetable too, for when live word has run out
            for timing in Set([train.timing, Timing(scheduled: train.timing.scheduled)]) {
                dates.insert(timing.expected.addingTimeInterval(train.isL ? 0.001 : 60))
                var moment = max(now, timing.expected.addingTimeInterval(-Double(GlanceRow.soonMinutes + 1) * 60))
                while moment < end, let next = timing.wait(now: moment).changesAt {
                    dates.insert(next)
                    moment = next
                }
            }
        }
        return dates.filter { $0 > now && $0 < end }.sorted()
    }

    // MARK: When to ask again

    private static let retry: TimeInterval = 15 * 60
    private static let whileNear: TimeInterval = 20 * 60
    /// Before the next train: soon enough that a delay or cancellation is in time to matter
    private static let ahead: TimeInterval = 40 * 60
    private static let atMost: TimeInterval = 3 * 60 * 60

    private static func refresh(_ glance: Glance, now: Date) -> Date {
        let next = glance.trains.first { !$0.hasGone(now: now) }?.timing.expected ?? .distantFuture
        let wait = next.timeIntervalSince(now) - ahead
        return now.addingTimeInterval(min(atMost, max(whileNear, wait)))
    }
}
