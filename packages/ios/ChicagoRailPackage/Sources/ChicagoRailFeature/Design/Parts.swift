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

    /// The side margins of everything on the panel: the system's, so it lines up with the title over it
    func gutter() -> some View { scenePadding(.horizontal) }
}

/// What something is at the leading edge and its time at the other, or one over the other when the text is very large
struct Sides<Leading: View, Trailing: View>: View {
    var alignment = VerticalAlignment.center
    @ViewBuilder let leading: Leading
    @ViewBuilder let trailing: Trailing
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 6) {
                leading
                trailing
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            HStack(alignment: alignment, spacing: 8) {
                leading
                Spacer(minLength: 0)
                trailing.layoutPriority(1)
            }
        }
    }
}

/// One of a few choices, side by side. The system's control keeps its small text whatever the text size, so at the
/// largest ones these are chips instead.
struct Segments<Value: Hashable>: View {
    private let title: String
    private let values: [Value]
    @Binding private var selection: Value
    private let name: (Value) -> String
    @Environment(\.dynamicTypeSize) private var typeSize

    init(_ title: String, _ values: [Value], selection: Binding<Value>, name: @escaping (Value) -> String) {
        self.title = title
        self.values = values
        _selection = selection
        self.name = name
    }

    var body: some View {
        if typeSize.isAccessibilitySize {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { chips }
                VStack(alignment: .leading, spacing: 0) { chips }
            }
            .accessibilityElement(children: .contain)
            .accessibilityLabel(title)
        } else {
            Picker(title, selection: $selection) {
                ForEach(values, id: \.self) { Text(name($0)).tag($0) }
            }
            .pickerStyle(.segmented)
        }
    }

    private var chips: some View {
        ForEach(values, id: \.self) { value in
            Button { selection = value } label: { Text(name(value)).chip(isOn: value == selection) }
                .buttonStyle(.pressable)
                .accessibilityAddTraits(value == selection ? .isSelected : [])
        }
    }
}

extension HorizontalAlignment {
    /// For what's at the trailing edge in `Sides`
    static func farSide(_ typeSize: DynamicTypeSize) -> HorizontalAlignment { typeSize.isAccessibilitySize ? .leading : .trailing }
}

extension View {
    /// Rises into place, the first few of a list one after another. Not below the fold, where nobody would see it.
    func arriving(_ index: Int = 0) -> some View { modifier(Arriving(index: index)) }
}

private struct Arriving: ViewModifier {
    let index: Int
    @State private var isHere = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        let isShown = isHere || reduceMotion || index >= 10
        content
            .opacity(isShown ? 1 : 0)
            .offset(y: isShown ? 0 : 14)
            .onAppear {
                withAnimation(.spring(duration: 0.45, bounce: 0.12).delay(Double(index) * 0.035)) { isHere = true }
            }
    }
}

/// Over a group of rows
struct SectionTitle: View {
    let title: String

    var body: some View {
        Text(title)
            .font(.title3.weight(.semibold))
            .accessibilityAddTraits(.isHeader)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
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
