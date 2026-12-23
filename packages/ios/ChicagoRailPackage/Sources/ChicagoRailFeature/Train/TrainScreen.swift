import ChicagoRailKit
import SwiftUI

/// One train: what happens next, over its stops as a line with the train on it
struct TrainScreen: View {
    let tripID: String
    let day: ServiceDay?
    @State private var train = Live<TrainRun>()
    /// The header's answer has scrolled away, so the bar gives it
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
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                TrainHeader(run: run).arriving()
                ForEach(run.alerts) { alert in
                    VStack(alignment: .leading, spacing: 4) {
                        Label(alert.title, systemImage: "exclamationmark.triangle").font(.subheadline.weight(.semibold))
                        if !alert.text.isEmpty { Text(alert.text).font(.footnote).foregroundStyle(Palette.quiet) }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .card()
                }
                LineDiagram(run: run).arriving(2)
                AlertsCard(run.lineAlerts)
                if run.isRunning, !run.isTracked {
                    Text("This train isn’t reporting where it is, so its place is by the timetable.")
                        .font(.footnote).foregroundStyle(Palette.quiet)
                }
            }
            .gutter()
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 150 } action: { _, isPast in
            withAnimation(.snappy(duration: 0.25)) { isScrolled = isPast }
        }
        .refreshable { await train.refresh() }
        .toolbar {
            ToolbarItem(placement: .principal) { bar(run) }
            ToolbarItem(placement: .topBarTrailing) { ShareLink(item: RailLink.train(run.id).url) }
        }
    }

    /// Which train it is, or once that's plain and the answer has scrolled away, the answer
    private func bar(_ run: TrainRun) -> some View {
        HStack(spacing: 9) {
            LineBar(line: run.line).frame(height: 30)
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
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityElement(children: .combine)
    }

    private func lines(_ title: String, _ detail: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title).font(.subheadline.weight(.semibold)).monospacedDigit()
            Text(detail).font(.caption).foregroundStyle(Palette.quiet)
        }
        .lineLimit(1)
    }
}
