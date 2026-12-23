import ChicagoRailKit
import SwiftUI

/// One train: a slab of its line's color with what happens next, over its stops as a line with the train on it
struct TrainScreen: View {
    let tripID: String
    let day: ServiceDay?
    @State private var train = Live<TrainRun>()
    /// The slab's answer has scrolled away, so the bar gives it
    @State private var isScrolled = false
    @Environment(Rail.self) private var rail
    @Environment(Navigator.self) private var navigator

    var body: some View {
        Group {
            if let run = train.answer {
                loaded(run)
            } else {
                ScrollView {
                    Group {
                        if let error = train.error { Notice(error) { train.retry() } } else { LoadingRows(count: 7) }
                    }
                    .gutter()
                    .padding(.top, 8)
                }
                .navigationTitle(train.error == nil ? "" : "Train")
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .keeping(train, "\(tripID) \(day?.rawValue ?? "")") { [api = rail.api, tripID, day] in
            if let day { try await api.train(RunID(tripID: tripID, day: day)) } else { try await api.train(tripID: tripID) }
        }
        .onChange(of: train.answer) { navigator.shownTrain = train.answer }
        .onAppear { navigator.shownTrain = train.answer }
        // It has reached the next stop: worth feeling
        .sensoryFeedback(trigger: train.answer?.nextIndex) { before, after in
            before != nil && after != nil ? .impact(weight: .medium) : nil
        }
    }

    private func loaded(_ run: TrainRun) -> some View {
        let color = Color(run.line.color)
        return ScrollView {
            VStack(spacing: 0) {
                TrainSlab(run: run)
                    // On up past the top, for when it's pulled down
                    .background(alignment: .bottom) { color.padding(.top, -1000) }
                VStack(alignment: .leading, spacing: 16) {
                    ForEach(run.alerts) { alert in
                        VStack(alignment: .leading, spacing: 4) {
                            Label(alert.title, systemImage: "exclamationmark.triangle").font(.subheadline.weight(.semibold))
                            if !alert.text.isEmpty { Text(alert.text).font(.footnote).foregroundStyle(Palette.quiet) }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        .card()
                    }
                    LineDiagram(run: run)
                    AlertsCard(run.lineAlerts)
                    if run.isRunning, !run.isTracked {
                        Text("This train isn’t reporting where it is, so its place is by the timetable.")
                            .font(.footnote).foregroundStyle(Palette.quiet)
                    }
                }
                .gutter()
                .padding(.vertical, 20)
            }
        }
        .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 150 } action: { _, isPast in
            withAnimation(.snappy(duration: 0.25)) { isScrolled = isPast }
        }
        .refreshable { await train.refresh() }
        .toolbarBackground(color, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .toolbarColorScheme(run.line.color.ink == .white ? .dark : .light, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .principal) { bar(run) }
            ToolbarItem(placement: .topBarTrailing) {
                ShareLink(item: RailLink.train(run.id).url).tint(run.line.color.ink.color)
            }
        }
        .tint(run.line.color.ink.color)
    }

    /// Which train it is, or once that's plain and the answer has scrolled away, the answer
    private func bar(_ run: TrainRun) -> some View {
        HStack(spacing: 9) {
            TrainTile(line: run.line, size: 30, isInverted: true)
            ZStack(alignment: .leading) {
                if isScrolled {
                    Clocked { now in
                        let headline = run.headline(now: now)
                        lines(headline.figure.text, headline.station?.shortName ?? headline.label)
                    }
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                } else {
                    lines(run.title, run.train.number == nil ? "CTA L" : run.line.name)
                        .transition(.move(edge: .top).combined(with: .opacity))
                }
            }
        }
        .foregroundStyle(run.line.color.ink.color)
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityElement(children: .combine)
    }

    private func lines(_ title: String, _ detail: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title).font(.subheadline.weight(.semibold)).monospacedDigit()
            Text(detail).font(.caption)
        }
        .lineLimit(1)
    }
}

extension LineColor.Ink {
    /// Something quiet on a line's color, like the rest of a bar. Text is always at full strength.
    var faint: Color { color.opacity(0.22) }
}
