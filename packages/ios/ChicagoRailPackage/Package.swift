// swift-tools-version: 6.1

import PackageDescription

let package = Package(
    name: "ChicagoRailFeature",
    platforms: [.iOS(.v18)],
    products: [
        // The API and the display rules, for the app and its widgets. Foundation only.
        .library(name: "ChicagoRailKit", targets: ["ChicagoRailKit"]),
        // Recorded answers, for UI tests and previews
        .library(name: "ChicagoRailFixtures", targets: ["ChicagoRailFixtures"]),
    ],
    targets: [
        .target(name: "ChicagoRailKit", resources: [.process("Bundled")]),
        .target(
            name: "ChicagoRailFixtures",
            dependencies: ["ChicagoRailKit"],
            resources: [.copy("Recorded")]
        ),
        .testTarget(name: "ChicagoRailKitTests", dependencies: ["ChicagoRailKit", "ChicagoRailFixtures"]),
    ]
)

// The screens need SwiftUI, so on Linux this package is the Kit alone and `swift test` works there
#if !os(Linux)
package.products += [
    .library(name: "ChicagoRailFeature", targets: ["ChicagoRailFeature"]),
    // What widgets and Live Activities look like: apart from the widget extension, which tests can't import
    .library(name: "ChicagoRailWidgetViews", targets: ["ChicagoRailWidgetViews"]),
]
package.targets += [
    .target(
        name: "ChicagoRailFeature",
        dependencies: ["ChicagoRailKit", "ChicagoRailFixtures"],
        resources: [.process("Resources")]
    ),
    .target(name: "ChicagoRailWidgetViews", dependencies: ["ChicagoRailKit"]),
    .testTarget(
        name: "ChicagoRailWidgetViewsTests", dependencies: ["ChicagoRailWidgetViews", "ChicagoRailKit", "ChicagoRailFixtures"]
    ),
    .testTarget(
        name: "ChicagoRailFeatureTests", dependencies: ["ChicagoRailFeature", "ChicagoRailKit", "ChicagoRailFixtures"]
    ),
]
#endif
