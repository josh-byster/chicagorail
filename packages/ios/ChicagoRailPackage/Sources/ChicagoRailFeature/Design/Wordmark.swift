import SwiftUI

/// The app's mark, a plain heavy C, with its name
struct Wordmark: View {
    var body: some View {
        HStack(spacing: 7) {
            Mark().frame(width: 22, height: 22)
            Text("Chicago Rail").font(.headline.weight(.bold)).foregroundStyle(Palette.ink)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Chicago Rail")
        .accessibilityAddTraits(.isHeader)
    }
}

/// The C of the app's icon: `logo.svg` on the website
struct Mark: View {
    var body: some View {
        GeometryReader { proxy in
            // The drawing's own units: a circle of radius 30.5 in a square of 84
            let unit = min(proxy.size.width, proxy.size.height) / 84
            Path { path in
                path.addArc(
                    center: CGPoint(x: 47 * unit, y: 42 * unit), radius: 30.5 * unit,
                    startAngle: .degrees(47), endAngle: .degrees(313), clockwise: false
                )
            }
            .stroke(Palette.ink, style: StrokeStyle(lineWidth: 23 * unit, lineCap: .round))
        }
        .accessibilityHidden(true)
    }
}
