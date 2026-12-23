import ChicagoRailKit
import SwiftUI

/// How the system draws a widget: as it is, or with one tint over everything (a tinted Home Screen, the Lock Screen),
/// where color says nothing and only what's there and how strongly is left.
enum Look { case color, tinted }

extension EnvironmentValues {
    @Entry var look = Look.color
}

extension Color {
    /// A line's color, as an accent on the surface. In the dark it's softened toward a light gray so that it doesn't
    /// look lit up, the darkest ones the most so that they show at all: as in the app and on the website.
    public init(_ line: LineColor) {
        self.init(uiColor: UIColor { traits in
            guard traits.userInterfaceStyle == .dark else { return UIColor(line, mixing: 0) }
            let brightness = 0.299 * line.red + 0.587 * line.green + 0.114 * line.blue
            return UIColor(line, mixing: brightness < 0.27 ? 0.42 : 0.22)
        })
    }

    init(hex: UInt32) {
        self.init(
            .sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255
        )
    }

    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { UIColor(Color(hex: $0.userInterfaceStyle == .dark ? dark : light)) })
    }

    /// Behind everything: a little lighter than the app's own in the dark, so it's seen on a black Home Screen
    public static let surface = Color(light: 0xFFFFFF, dark: 0x151517)
    static let quiet = Color(light: 0x5F5F66, dark: 0xA2A2AA)
    static let hairline = Color(light: 0xE4E4E8, dark: 0x2F2F33)
    static let good = Color(light: 0x04784F, dark: 0x34D399)

    /// How a train is running
    init(_ tone: RunningStatus.Tone) {
        self = switch tone {
        case .neutral: .quiet
        case .good: .good
        case .warning: Color(light: 0xB04A02, dark: 0xFBBF24)
        case .bad: Color(light: 0xC81E1E, dark: 0xF87171)
        }
    }
}

extension UIColor {
    fileprivate convenience init(_ line: LineColor, mixing amount: Double) {
        func mixed(_ channel: Double) -> Double { channel + (205 / 255 - channel) * amount }
        self.init(red: mixed(line.red), green: mixed(line.green), blue: mixed(line.blue), alpha: 1)
    }
}

/// Secondary text: gray, or on a line's color and under a tint just fainter
private struct Quiet: ViewModifier {
    @Environment(\.look) private var look

    func body(content: Content) -> some View {
        content.foregroundStyle(look == .color ? AnyShapeStyle(Color.quiet) : AnyShapeStyle(.secondary))
    }
}

extension View {
    func quiet() -> some View { modifier(Quiet()) }
}

/// Which line: a thin rounded bar of its color beside what's about it. Its name is always written there too.
struct LineBar: View {
    let line: LineBadge
    @Environment(\.look) private var look

    var body: some View {
        Capsule()
            .fill(look == .color ? Color(line.color) : .primary.opacity(0.5))
            .frame(width: 4)
            .accessibilityHidden(true)
    }
}

/// The same where there's only room for a dot.
struct LineDot: View {
    let line: LineBadge
    var size: CGFloat = 8
    @Environment(\.look) private var look

    var body: some View {
        Circle()
            .fill(look == .color ? Color(line.color) : .primary.opacity(0.5))
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// Chicago Rail's C, in whatever color it's given.
struct Mark: View {
    var size: CGFloat = 28

    var body: some View {
        MarkShape()
            .stroke(style: StrokeStyle(lineWidth: size * 23 / 84, lineCap: .round))
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// `packages/frontend/public/logo.svg`
private struct MarkShape: Shape {
    func path(in rect: CGRect) -> Path {
        let scale = rect.width / 84
        let end = atan2(27.69 - 50, 70.8 - 50)
        return Path { path in
            path.addArc(
                center: CGPoint(x: rect.minX + (50 - 3) * scale, y: rect.minY + (50 - 8) * scale), radius: 30.5 * scale,
                startAngle: .radians(end), endAngle: .radians(-end), clockwise: true
            )
        }
    }
}
