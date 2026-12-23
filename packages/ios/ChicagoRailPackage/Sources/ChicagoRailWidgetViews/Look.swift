import ChicagoRailKit
import SwiftUI

/// How the system draws a widget: as it is, or with one tint over everything (a tinted Home Screen, the Lock Screen),
/// where color says nothing and only what's there and how strongly is left.
enum Look { case color, tinted }

extension EnvironmentValues {
    @Entry var look = Look.color
}

extension Color {
    public init(_ color: LineColor) {
        self.init(.sRGB, red: color.red, green: color.green, blue: color.blue)
    }

    public init(_ ink: LineColor.Ink) {
        self = ink == .black ? .black : .white
    }

    init(hex: UInt32) {
        self.init(
            .sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255
        )
    }

    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { UIColor(Color(hex: $0.userInterfaceStyle == .dark ? dark : light)) })
    }

    /// Behind everything: the website's panel, a little lighter in the dark so it's seen on a black Home Screen
    static let surface = Color(light: 0xFFFFFF, dark: 0x151517)
    static let quiet = Color(light: 0x5F5F67, dark: 0xA6A6AF)
    static let live = Color(light: 0x009966, dark: 0x00D492)

    /// Readable as small text on the surface
    init(_ tone: RunningStatus.Tone) {
        self = switch tone {
        case .neutral: .quiet
        case .good: Color(light: 0x007A55, dark: 0x00D492)
        case .warning: Color(light: 0xB45309, dark: 0xFFB900)
        case .bad: Color(light: 0xC10007, dark: 0xFF6467)
        }
    }

    /// On a pill of a line color's ink
    init(_ tone: RunningStatus.Tone, on ink: LineColor.Ink) {
        let onBlack = ink == .black
        self = switch tone {
        case .neutral: onBlack ? .white : .black
        case .good: Color(hex: onBlack ? 0x00D492 : 0x007A55)
        case .warning: Color(hex: onBlack ? 0xFFB900 : 0xB45309)
        case .bad: Color(hex: onBlack ? 0xFF6467 : 0xC10007)
        }
    }
}

/// Secondary text: gray, or on a line's color and under a tint just fainter
private struct Quiet: ViewModifier {
    @Environment(\.look) private var look

    func body(content: Content) -> some View {
        content.foregroundStyle(look == .color ? AnyShapeStyle(Color.quiet) : AnyShapeStyle(.secondary))
    }
}

/// A solid field of a line's color, with what's on it in black or white
private struct LineField: ViewModifier {
    let color: LineColor
    @Environment(\.look) private var look

    func body(content: Content) -> some View {
        if look == .color {
            content.foregroundStyle(Color(color.ink)).background(Color(color))
        } else {
            content.foregroundStyle(.primary).background(Color.primary.opacity(0.16))
        }
    }
}

extension View {
    func quiet() -> some View { modifier(Quiet()) }
    func lineField(_ color: LineColor) -> some View { modifier(LineField(color: color)) }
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
