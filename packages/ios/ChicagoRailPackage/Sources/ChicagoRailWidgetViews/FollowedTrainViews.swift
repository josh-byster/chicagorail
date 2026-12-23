import ChicagoRailKit
import SwiftUI

/// A followed train on the Lock Screen: how long is left is the largest thing on it.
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
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 8) {
                FollowedTrainTitle(train)
                Spacer(minLength: 4)
                FollowedTrainStatus(moment)
                refresh
            }
            FollowedTrainRide(train, moment)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 13)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(Color.primary)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }
}

/// Which train.
public struct FollowedTrainTitle: View {
    private let train: FollowedTrain

    public init(_ train: FollowedTrain) { self.train = train }

    public var body: some View {
        HStack(spacing: 9) {
            LineBar(line: train.line)
            VStack(alignment: .leading, spacing: 0) {
                Text(train.title).font(.subheadline.weight(.bold))
                Text("\(train.isL ? "" : "\(train.line.text) ")to \(train.goingTo)").font(.caption.weight(.medium)).quiet()
            }
            .lineLimit(1)
            .minimumScaleFactor(0.8)
        }
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
    }
}

/// How it's running, unless that's already the largest thing. An L train isn't called live: nothing updates this by
/// itself, and it says when it was true.
public struct FollowedTrainStatus: View {
    private let moment: FollowedTrainMoment

    public init(_ moment: FollowedTrainMoment) { self.moment = moment }

    public var body: some View {
        if moment.status != .live, moment.headline != .words(moment.status.label) {
            Text(moment.status.label)
                .font(.footnote.weight(.bold))
                .foregroundStyle(Color(moment.status.tone))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
    }
}

/// The wait, what it's until, and the ride as a bar that fills by itself.
public struct FollowedTrainRide: View {
    private let train: FollowedTrain
    private let moment: FollowedTrainMoment
    private let size: CGFloat
    @Environment(\.isPicture) private var isPicture

    public init(_ train: FollowedTrain, _ moment: FollowedTrainMoment, size: CGFloat = 42) {
        self.train = train
        self.moment = moment
        self.size = size
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .center, spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    // One line where it can be: the island has no room for two
                    ViewThatFits(in: .horizontal) {
                        Text(moment.label).lineLimit(1)
                        CompactName(moment.label).lineLimit(size < 42 ? 1 : 2).minimumScaleFactor(0.8)
                    }
                    .font(.subheadline.weight(.semibold))
                    Text(moment.asOf).font(.caption.weight(.medium)).lineLimit(1).quiet()
                }
                Spacer(minLength: 4)
                HeadlineText(headline: moment.headline, size: size)
                    .foregroundStyle(moment.status.tone == .bad ? Color(.bad) : .primary)
                    .layoutPriority(1)
            }
            bar
            HStack(spacing: 4) {
                time(moment.ride.leaves)
                Spacer(minLength: 4)
                Text(moment.nextStop ?? "").fontWeight(.medium).lineLimit(1).minimumScaleFactor(0.8).quiet()
                Spacer(minLength: 4)
                time(moment.ride.arrives)
            }
            .font(.caption.weight(.bold))
            .monospacedDigit()
        }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var bar: some View {
        let track = Color.primary.opacity(0.12)
        if isPicture, let progress = moment.ride.progress {
            let gone = Date().timeIntervalSince(progress.lowerBound) / progress.upperBound.timeIntervalSince(progress.lowerBound)
            Capsule().fill(track).frame(height: 4).overlay(alignment: .leading) {
                GeometryReader { Capsule().fill(Color(train.line.color)).frame(width: $0.size.width * min(1, max(0, gone))) }
            }
        } else if let progress = moment.ride.progress {
            // Drawn by the system as time passes, and empty until the train leaves
            ProgressView(timerInterval: progress, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                .progressViewStyle(.linear)
                .tint(Color(train.line.color))
                .background(track, in: .capsule)
                .accessibilityHidden(true)
        } else {
            Capsule().fill(track).frame(height: 4).accessibilityHidden(true)
        }
    }

    private func time(_ timing: Timing) -> some View {
        HStack(spacing: 4) {
            if let replaced = timing.replacedTime {
                Text(ChicagoTime.clockDigits(replaced)).strikethrough().fontWeight(.medium).quiet()
            }
            if timing.isOff {
                Text(ChicagoTime.clock(timing.expected)).strikethrough().fontWeight(.medium).quiet()
            } else {
                Text(ChicagoTime.clock(timing.expected))
            }
        }
        .fixedSize()
    }
}

/// A countdown the system runs, or a word when there's nothing to count.
struct HeadlineText: View {
    let headline: FollowedTrainMoment.Headline
    let size: CGFloat
    var alignment = Alignment.trailing

    var body: some View {
        Group {
            switch headline {
            case .countdown(let date):
                Text(timerInterval: min(Date(), date)...date, countsDown: true)
                    .monospacedDigit()
                    .multilineTextAlignment(alignment == .center ? .center : .trailing)
                    // It would take all the width there is
                    .frame(width: size * (date.timeIntervalSinceNow >= 3600 ? 3.7 : 2.7), alignment: alignment)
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

/// Left of the camera: its line.
public struct FollowedTrainIslandLine: View {
    private let train: FollowedTrain

    public init(_ train: FollowedTrain) { self.train = train }

    public var body: some View {
        HStack(spacing: 5) {
            LineBar(line: train.line).frame(height: 12)
            Text(train.line.text).font(.system(size: 14, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .padding(.leading, 3)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(train.title)
    }
}

/// Right of the camera: how long. Or alone, when another app shares the island.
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
            VStack(spacing: 2) {
                content(size: 12)
                Capsule().fill(Color(train.line.color)).frame(width: 14, height: 3)
            }
            .foregroundStyle(color)
        } else {
            content(size: 15).foregroundStyle(color).padding(.trailing, 2)
        }
    }

    @ViewBuilder private func content(size: CGFloat) -> some View {
        switch moment.headline {
        case .countdown(let date) where date.timeIntervalSinceNow >= 3600:
            // More than an hour off, the time it is there is shorter and says more
            Text(ChicagoTime.clockDigits(date)).font(.system(size: size, weight: .bold)).monospacedDigit()
        case .words where isAlone && moment.status.tone == .bad:
            Image(systemName: "xmark").font(.system(size: size, weight: .heavy)).accessibilityLabel(moment.status.label)
        case .words where isAlone:
            Image(systemName: "tram.fill").font(.system(size: size, weight: .semibold))
        default:
            HeadlineText(headline: moment.headline, size: size, alignment: isAlone ? .center : .trailing)
        }
    }

    /// White unless something's wrong
    private var color: Color {
        switch moment.status.tone {
        case .warning, .bad: Color(moment.status.tone)
        case .neutral, .good: .white
        }
    }
}
