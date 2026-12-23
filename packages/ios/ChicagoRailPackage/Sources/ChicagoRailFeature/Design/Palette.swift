import ChicagoRailKit
import SwiftUI

/// The app's own colors, flat and mostly neutral: line colors are the only decoration. As on the website.
enum Palette {
    /// The sheet
    static let panel = Color(light: 0xFFFFFF, dark: 0x0C0C0D)
    /// A tile on it
    static let card = Color(light: 0xF2F2F5, dark: 0x1C1C1F)
    /// Something on a card, or a quiet track
    static let raised = Color(light: 0xDFDFE4, dark: 0x333338)
    static let hairline = Color(light: 0xE4E4E8, dark: 0x2A2A2D)

    static let ink = Color(light: 0x18181B, dark: 0xF6F6F7)
    static let quiet = Color(light: 0x5F5F66, dark: 0xA2A2AA)

    /// How a train is running
    static let good = Color(light: 0x04784F, dark: 0x34D399)
    static let warning = Color(light: 0xB04A02, dark: 0xFBBF24)
    static let bad = Color(light: 0xC81E1E, dark: 0xF87171)
}

extension Color {
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { UIColor(hex: $0.userInterfaceStyle == .dark ? dark : light) })
    }

    /// Softened in the dark
    init(_ line: LineColor) {
        self.init(uiColor: UIColor { UIColor(line.onGround($0.userInterfaceStyle == .dark ? .dark : .light)) })
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255,
            alpha: 1
        )
    }

    convenience init(_ line: LineColor) {
        self.init(red: line.red, green: line.green, blue: line.blue, alpha: 1)
    }
}

extension LineColor {
    /// In the dark, where full-strength colors look lit up and maroon, brown, purple and navy hardly show: mixed with
    /// a light grey, the dark ones by enough to be seen
    var softened: LineColor {
        let brightness = 0.299 * red + 0.587 * green + 0.114 * blue
        let share = brightness < 0.15 ? 0.36 : brightness < 0.27 ? 0.22 : 0.14
        func soft(_ channel: Double) -> Int { Int(((channel + (0.804 - channel) * share) * 255).rounded()) }
        return LineColor(hex: String(format: "%02X%02X%02X", soft(red), soft(green), soft(blue))) ?? self
    }

    func onGround(_ scheme: ColorScheme) -> LineColor { scheme == .dark ? softened : self }
}

extension LineColor.Ink {
    var color: Color { self == .black ? .black : .white }
}

extension RunningStatus.Tone {
    /// On the panel or a card
    var color: Color {
        switch self {
        case .neutral: Palette.quiet
        case .good: Palette.good
        case .warning: Palette.warning
        case .bad: Palette.bad
        }
    }
}
