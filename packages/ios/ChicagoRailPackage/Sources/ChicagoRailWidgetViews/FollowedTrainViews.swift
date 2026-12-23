import ChicagoRailKit
import SwiftUI

/// A followed train on the Lock Screen: a solid field of its line's color, how long is left the largest thing on it.
public struct FollowedTrainCard<Refresh: View>: View {
    private let train: FollowedTrain
    private let moment: FollowedTrainMoment
    private let refresh: Refresh

    /// `refresh`: a button that asks how the train is doing
    public init(_ train: FollowedTrain, _ moment: FollowedTrainMoment, @ViewBuilder refresh: () -> Refresh) {
        self.train = train
        self.moment = moment
        self.refresh = refresh()
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                TrainGlyph(line: train.line, isInverted: true)
                VStack(alignment: .leading, spacing: 0) {
                    Text(train.title).font(.subheadline.weight(.bold))
                    Text("to \(train.goingTo)").font(.caption.weight(.medium))
                }
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                Spacer(minLength: 4)
                if moment.headline != .words(moment.status.label) { StatusPill(status: moment.status, line: train.line) }
                refresh
            }
            FollowedTrainRide(moment: moment, line: train.line)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(Color(train.line.color.ink))
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }
}

/// The wait, what it's until, and the ride as a bar that fills by itself.
struct FollowedTrainRide: View {
    let moment: FollowedTrainMoment
    let line: LineBadge
    var size: CGFloat = 42

    private var ink: Color { Color(line.color.ink) }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(moment.label).font(.headline.weight(.bold)).lineLimit(2).minimumScaleFactor(0.8)
                    Text(moment.asOf).font(.caption.weight(.medium)).lineLimit(1)
                }
                Spacer(minLength: 4)
                HeadlineText(headline: moment.headline, size: size).layoutPriority(1)
            }
            bar
            HStack(spacing: 4) {
                time(moment.ride.leaves)
                Spacer(minLength: 4)
                Text(moment.nextStop ?? "").fontWeight(.medium).lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength: 4)
                time(moment.ride.arrives)
            }
            .font(.caption.weight(.bold))
            .monospacedDigit()
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var bar: some View {
        if let progress = moment.ride.progress {
            // Drawn by the system as time passes, and empty until the train leaves
            ProgressView(timerInterval: progress, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                .progressViewStyle(.linear)
                .tint(ink)
                .background(ink.opacity(0.2), in: .capsule)
                .accessibilityHidden(true)
        } else {
            Capsule().fill(ink.opacity(0.2)).frame(height: 4).accessibilityHidden(true)
        }
    }

    private func time(_ timing: Timing) -> some View {
        HStack(spacing: 4) {
            if let replaced = timing.replacedTime {
                Text(ChicagoTime.clockDigits(replaced)).strikethrough().fontWeight(.medium).opacity(0.75)
            }
            Text(ChicagoTime.clock(timing.expected)).strikethrough(timing.isOff)
        }
        .fixedSize()
    }
}

/// A countdown the system runs, or a word when there's nothing to count.
struct HeadlineText: View {
    let headline: FollowedTrainMoment.Headline
    let size: CGFloat

    var body: some View {
        Group {
            switch headline {
            case .countdown(let date):
                Text(timerInterval: min(Date(), date)...date, countsDown: true)
                    .monospacedDigit()
                    .multilineTextAlignment(.trailing)
                    // It would take all the width there is
                    .frame(width: size * (date.timeIntervalSinceNow >= 3600 ? 3.7 : 2.7), alignment: .trailing)
            case .words(let words):
                Text(words)
            }
        }
        .font(.system(size: size, weight: .bold))
        .tracking(size * -0.03)
        .lineLimit(1)
        .minimumScaleFactor(0.5)
    }
}

/// The front of a train on its line's color, or on a line's color the other way around.
struct TrainGlyph: View {
    let line: LineBadge
    var isInverted = false
    var size: CGFloat = 32

    var body: some View {
        let ink = Color(line.color.ink)
        Image(systemName: "tram.fill")
            .font(.system(size: size * 0.52, weight: .semibold))
            .foregroundStyle(isInverted ? Color(line.color) : ink)
            .frame(width: size, height: size)
            .background(isInverted ? ink : Color(line.color), in: .rect(cornerRadius: size * 0.28))
            .accessibilityHidden(true)
    }
}

/// "22 min late", on the ink of a line's color.
struct StatusPill: View {
    let status: RunningStatus
    let line: LineBadge

    var body: some View {
        Text(status.label)
            .font(.caption.weight(.bold))
            .lineLimit(1)
            .foregroundStyle(Color(status.tone, on: line.color.ink))
            .padding(.horizontal, 9)
            .padding(.vertical, 4)
            .background(Color(line.color.ink), in: .capsule)
            .fixedSize()
    }
}

/// For the button that asks again, in the color of what it's on.
public struct RefreshGlyph: View {
    public init() {}

    public var body: some View {
        Image(systemName: "arrow.clockwise")
            .font(.system(size: 14, weight: .bold))
            .frame(width: 30, height: 30)
            .contentShape(.circle)
            .accessibilityLabel("Refresh")
    }
}

// MARK: Dynamic Island, always on black

/// Around the camera, opened up: which train, and how it's running.
public struct FollowedTrainIslandTitle: View {
    private let train: FollowedTrain

    public init(_ train: FollowedTrain) { self.train = train }

    public var body: some View {
        HStack(spacing: 8) {
            TrainGlyph(line: train.line, size: 28)
            VStack(alignment: .leading, spacing: 0) {
                Text(train.title).font(.footnote.weight(.bold))
                Text("to \(train.goingTo)").font(.caption2.weight(.medium)).foregroundStyle(.white.opacity(0.7))
            }
            .lineLimit(1)
            .minimumScaleFactor(0.7)
        }
        .dynamicTypeSize(...DynamicTypeSize.large)
    }
}

public struct FollowedTrainIslandStatus: View {
    private let moment: FollowedTrainMoment

    public init(_ moment: FollowedTrainMoment) { self.moment = moment }

    public var body: some View {
        Text(moment.status.label)
            .font(.footnote.weight(.bold))
            .foregroundStyle(Color(moment.status.tone, on: .black))
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .dynamicTypeSize(...DynamicTypeSize.large)
    }
}

/// Under the camera, opened up: the same ride as on the Lock Screen, on a slab of the line's color.
public struct FollowedTrainIslandRide: View {
    private let train: FollowedTrain
    private let moment: FollowedTrainMoment

    public init(_ train: FollowedTrain, _ moment: FollowedTrainMoment) {
        self.train = train
        self.moment = moment
    }

    public var body: some View {
        FollowedTrainRide(moment: moment, line: train.line, size: 34)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .foregroundStyle(Color(train.line.color.ink))
            .background(Color(train.line.color), in: .rect(cornerRadius: 18))
            .dynamicTypeSize(...DynamicTypeSize.large)
    }
}

/// Left of the camera: its line.
public struct FollowedTrainIslandLine: View {
    private let train: FollowedTrain

    public init(_ train: FollowedTrain) { self.train = train }

    public var body: some View {
        Text(train.line.text)
            .font(.system(size: 13, weight: .bold))
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .foregroundStyle(Color(train.line.color.ink))
            .padding(.horizontal, 7)
            .frame(maxWidth: 58, minHeight: 23)
            .background(Color(train.line.color), in: .capsule)
            .accessibilityLabel(train.title)
    }
}

/// Right of the camera, or alone when another app shares the island: how long.
public struct FollowedTrainIslandWait: View {
    private let train: FollowedTrain
    private let moment: FollowedTrainMoment
    private let isAlone: Bool

    public init(_ train: FollowedTrain, _ moment: FollowedTrainMoment, isAlone: Bool = false) {
        self.train = train
        self.moment = moment
        self.isAlone = isAlone
    }

    public var body: some View {
        if isAlone {
            content(size: 12)
                .foregroundStyle(Color(train.line.color.ink))
                .frame(width: 36, height: 36)
                .background(Color(train.line.color), in: .circle)
        } else {
            content(size: 15).foregroundStyle(color).padding(.trailing, 2)
        }
    }

    @ViewBuilder private func content(size: CGFloat) -> some View {
        switch moment.headline {
        case .countdown(let date) where isAlone && date.timeIntervalSinceNow >= 3600:
            // Too long for so small a circle, where it wouldn't be what anyone looks for
            Text(ChicagoTime.clockDigits(date)).font(.system(size: size, weight: .bold)).monospacedDigit()
        case .words where isAlone && moment.status.tone == .bad:
            Image(systemName: "xmark").font(.system(size: size + 2, weight: .heavy)).accessibilityLabel(moment.status.label)
        case .words where isAlone:
            Image(systemName: "tram.fill").font(.system(size: size + 2, weight: .semibold))
        default:
            HeadlineText(headline: moment.headline, size: size)
        }
    }

    /// White unless something's wrong
    private var color: Color {
        switch moment.status.tone {
        case .warning, .bad: Color(moment.status.tone, on: .black)
        case .neutral, .good: .white
        }
    }
}
