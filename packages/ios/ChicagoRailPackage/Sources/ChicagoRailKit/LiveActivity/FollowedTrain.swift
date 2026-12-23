import Foundation

/// A train a rider follows on the Lock Screen and in the Dynamic Island: what doesn't change about it.
///
/// Nothing can reach a Live Activity but the app, and the app is rarely running. So what's shown has to stay true by
/// itself: a countdown the system runs to the last known time, and when that was known. It also has to make sense
/// hours later, for a rider who hasn't opened the app since: when it was due, not that it's due now.
public struct FollowedTrain: Codable, Hashable, Sendable {
    public let run: RunID
    public let line: LineBadge
    public let isL: Bool
    /// "Train 1251", or "Red Line" on the L
    public let title: String
    /// "Aurora", "Loop and back"
    public let goingTo: String
    /// Where the rider gets on, or its first stop
    public let from: String
    /// Nil when they're on it already
    let boards: Stop?
    /// Where they get off: its last stop unless they said
    public let exits: Stop

    /// One call along its run: a train can be at a station twice
    public struct Stop: Codable, Hashable, Sendable {
        public let name: String
        let sequence: Int

        init(_ stop: TrainStop) {
            name = stop.station.shortName
            sequence = stop.sequence
        }
    }

    /// `boarding` and `exiting`: stops of this run, if the rider has chosen any
    public init(_ run: TrainRun, boarding: TrainStop? = nil, exiting: TrainStop? = nil) {
        self.run = run.id
        line = LineBadge(run.line)
        isL = run.line.isL
        title = run.title
        goingTo = run.goingTo
        let exit = exiting ?? run.terminus
        exits = Stop(exit)
        // Someone who hasn't said is waiting for it to set out, or riding it
        from = (boarding ?? run.origin).station.shortName
        let start = boarding ?? (run.hasLeft(run.origin, now: run.generatedAt) ? nil : run.origin)
        boards = start.flatMap { $0.sequence < exit.sequence ? Stop($0) : nil }
    }

    /// How it's doing by an answer from the API. Nil if the run no longer makes the rider's stops.
    public func state(_ run: TrainRun, now: Date) -> State? {
        func stop(_ stop: Stop) -> TrainStop? { run.stops.first { $0.sequence == stop.sequence } }
        guard let exit = stop(exits) else { return nil }
        // Riding, all that's needed of where they got on is when
        let board = boards.map(stop) ?? run.origin
        guard let board else { return nil }
        let isWaiting = boards != nil && !run.hasLeft(board, now: now)
        return State(
            asOf: run.generatedAt,
            leaving: board.timing,
            isWaiting: isWaiting,
            startsThere: board.sequence == run.origin.sequence,
            exiting: exit.timing,
            nextStop: run.isAtItsEnd ? nil : run.nextStop?.station.shortName,
            isCanceled: run.isCanceled,
            isOver: !run.isCanceled && !isWaiting && (run.isAtItsEnd || run.hasLeft(exit, now: now))
        )
    }

    /// What changes as it goes.
    public struct State: Codable, Hashable, Sendable {
        /// When all of this was true
        public let asOf: Date
        /// Where the rider gets on, or its first stop
        let leaving: Timing
        /// It hasn't left there yet
        let isWaiting: Bool
        /// It starts from there, rather than coming to it
        let startsThere: Bool
        let exiting: Timing
        /// The stop it was at or heading to
        let nextStop: String?
        let isCanceled: Bool
        /// It has been where the rider gets off
        public let isOver: Bool

        /// Nothing more will happen that a rider would wait for
        public var isDone: Bool { isOver || isCanceled }
    }
}

extension TrainRun {
    /// It has been to a stop and gone. An L train that isn't reporting is taken to keep to its timetable: there's
    /// nothing else to go by.
    fileprivate func hasLeft(_ stop: TrainStop, now: Date) -> Bool {
        guard let index = stops.firstIndex(of: stop), !isCanceled else { return false }
        return switch phase(of: index) {
        case .passed: true
        case .next: false
        case .ahead: !isRunning && stop.timing.hasGone(now: now)
        }
    }

    fileprivate var isAtItsEnd: Bool { phase(of: stops.count - 1) == .passed }
}

/// A followed train as it reads at a moment, which may be well after anyone heard about it.
public struct FollowedTrainMoment: Hashable, Sendable {
    public let headline: Headline
    /// What the headline is about: "Leaves Chicago Union Station", "Gets to Naperville"
    public let label: String
    /// How it's running where the headline is about: "22 min late", or on the L "Live"
    public let status: RunningStatus
    /// The rider's ride, or the whole run
    public let ride: Ride
    /// "Next stop Cicero"
    public let nextStop: String?
    /// "As of 5:09 PM"
    public let asOf: String

    public enum Headline: Hashable, Sendable {
        case countdown(to: Date)
        /// "Canceled", "Not stopping", "Arrived", or the last known time itself once it has passed
        case words(String)
    }

    public struct Ride: Hashable, Sendable {
        public let from, to: String
        public let leaves, arrives: Timing
        /// To fill by the clock, from when it leaves; nil when nobody will be riding
        public let progress: ClosedRange<Date>?
    }
}

extension FollowedTrain {
    public func moment(_ state: State, now: Date) -> FollowedTrainMoment {
        // Once that time has passed without word, by all that's known it has left with the rider
        let isWaiting = state.isWaiting && (state.leaving.isOff || now < state.leaving.expected)
        let target = isWaiting ? state.leaving : state.exiting
        let skipped = state.isWaiting && state.leaving.status == .skipped ? from
            : state.exiting.status == .skipped ? exits.name : nil
        let isCanceled = state.isCanceled || target.status == .canceled

        let headline: FollowedTrainMoment.Headline
        let label: String
        if isCanceled {
            headline = .words(RunningStatus.canceled.label)
            label = "Not running"
        } else if let skipped {
            headline = .words(RunningStatus.skipped.label)
            label = "at \(skipped)"
        } else {
            let isDue = !state.isOver && now >= target.expected
            headline = state.isOver ? .words("Arrived")
                : isDue ? .words(ChicagoTime.clock(target.expected)) : .countdown(to: target.expected)
            label = isDue ? "Due at \(exits.name)" : state.isOver ? "At \(exits.name)"
                : !isWaiting ? "Gets to \(exits.name)" : state.startsThere ? "Leaves \(from)" : "Gets to \(from)"
        }
        let isOff = isCanceled || skipped != nil
        let isMoving = !isOff && !state.isOver && now < target.expected
        return FollowedTrainMoment(
            headline: headline, label: label,
            status: isCanceled ? .canceled : skipped != nil ? .skipped : target.status,
            ride: .init(
                from: from, to: exits.name, leaves: state.leaving, arrives: state.exiting,
                progress: isOff || state.leaving.expected >= state.exiting.expected
                    ? nil : state.leaving.expected...state.exiting.expected
            ),
            nextStop: isMoving ? state.nextStop.map { "Next stop \($0)" } : nil,
            asOf: "As of \(ChicagoTime.clock(state.asOf))"
        )
    }

    /// `isStale`: drawn for when the stale date has come, though the system may draw that ahead of time
    public func moment(_ state: State, now: Date, isStale: Bool) -> FollowedTrainMoment {
        moment(state, now: isStale ? max(now, staleDate(state, now: state.asOf) ?? now) : now)
    }

    /// The system draws a Live Activity once more by itself, at its stale date. The moment that needs it most is when
    /// the train leaves with the rider, to count to where they get off; then when it's due there.
    public func staleDate(_ state: State, now: Date) -> Date? {
        guard case .countdown(let date) = moment(state, now: now).headline else { return nil }
        return date.addingTimeInterval(1)
    }

    /// When it goes from the Lock Screen once nothing more will happen: when it has been read. That it got there is old
    /// news five minutes later, and that it's canceled is worth an hour to someone who hasn't looked yet.
    public func dismissal(_ state: State, now: Date) -> Date {
        state.isOver
            ? min(now, state.exiting.expected).addingTimeInterval(5 * 60)
            : min(now.addingTimeInterval(60 * 60), max(state.leaving.expected, now.addingTimeInterval(5 * 60)))
    }

    /// Long past when it was due where the rider gets off, by the last word there was. Without a new answer there's
    /// nothing left to follow.
    public func isPast(_ state: State, now: Date) -> Bool {
        now > state.exiting.expected.addingTimeInterval(30 * 60)
    }
}
