import ChicagoRailKit
import SwiftUI

/// Gives a little under the finger
struct PressableStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(.rect)
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .opacity(configuration.isPressed ? 0.75 : 1)
            .animation(.snappy(duration: 0.2), value: configuration.isPressed)
    }
}

extension ButtonStyle where Self == PressableStyle {
    static var pressable: PressableStyle { PressableStyle() }
}

extension View {
    /// A flat tile
    func card(_ padding: Double = 16) -> some View {
        self.padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Palette.card, in: .rect(cornerRadius: 20))
    }

    /// A small choice in a row of them
    func chip(isOn: Bool = false) -> some View {
        font(.subheadline.weight(.medium))
            .lineLimit(1)
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
            .foregroundStyle(isOn ? Palette.panel : Palette.ink)
            .background(isOn ? Palette.ink : Palette.card, in: .capsule)
            // The pill is smaller than a finger
            .padding(.vertical, 4)
            .contentShape(.rect)
    }

    /// The side margins of everything on the panel
    func gutter() -> some View { padding(.horizontal, 20) }
}

/// Over a group of rows, with a way to the rest of them
struct SectionTitle: View {
    let title: String
    var screen: Screen?
    var action = "See all"

    var body: some View {
        HStack {
            Text(title).font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
            Spacer()
            if let screen {
                NavigationLink(value: screen) {
                    HStack(spacing: 3) {
                        Text(action)
                        Image(systemName: "chevron.right").imageScale(.small)
                    }
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Palette.quiet)
                    .frame(minHeight: 44)
                }
                .buttonStyle(.pressable)
                .accessibilityLabel("\(action), \(title)")
            }
        }
        .frame(minHeight: 44)
    }
}

/// Something isn't there: why, and what to do about it
struct Notice: View {
    let symbol: String
    let title: String
    let message: String
    var actionName = "Try again"
    var action: (() -> Void)?

    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: symbol)
                .font(.title2)
                .foregroundStyle(Palette.quiet)
                .padding(.bottom, 4)
                .accessibilityHidden(true)
            Text(title).font(.headline)
            Text(message).font(.subheadline).foregroundStyle(Palette.quiet)
            if let action {
                Button(action: action) { Text(actionName).chip(isOn: true) }
                    .buttonStyle(.pressable)
                    .padding(.top, 6)
            }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 32)
        .padding(.horizontal, 20)
        .background(Palette.card, in: .rect(cornerRadius: 20))
    }
}

extension Notice {
    init(_ error: RailError, retry: @escaping () -> Void) {
        let isOffline = error == .offline
        self.init(
            symbol: isOffline ? "wifi.slash" : error.canRetry ? "exclamationmark.triangle" : "tram",
            title: isOffline ? "You’re offline" : error.canRetry ? "Couldn’t load this" : "Not in the schedule",
            message: isOffline ? "Check your connection and try again." : error.message,
            action: error.canRetry ? retry : nil
        )
    }
}

/// Rows' shape while they load. An answer that comes quickly never shows it.
struct LoadingRows: View {
    var count = 5
    @State private var isShown = false

    var body: some View {
        VStack(spacing: 0) {
            ForEach(0..<count, id: \.self) { index in
                HStack(spacing: 12) {
                    RoundedRectangle(cornerRadius: 12).frame(width: 44, height: 44)
                    VStack(alignment: .leading, spacing: 8) {
                        RoundedRectangle(cornerRadius: 4).frame(width: [140, 104, 124][index % 3], height: 14)
                        RoundedRectangle(cornerRadius: 4).frame(width: 76, height: 10)
                    }
                    Spacer()
                    RoundedRectangle(cornerRadius: 6).frame(width: 52, height: 22)
                }
                .frame(height: 68)
            }
        }
        .foregroundStyle(Palette.card)
        .opacity(isShown ? 1 : 0)
        .task {
            try? await Task.sleep(for: .milliseconds(250))
            withAnimation(.easeOut(duration: 0.2)) { isShown = true }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Loading")
    }
}
