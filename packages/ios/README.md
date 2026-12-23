# Chicago Rail for iPhone

A live map of Metra and CTA's L with everything else in a sheet over it: the next trains from saved stations and trips, station boards, trips between two stations, and any train followed stop by stop. It uses the public API at `api.chicagorail.app`, like the website, and follows the same design ([DESIGN.md](../frontend/DESIGN.md)).

Open `ChicagoRail.xcworkspace` in Xcode 26 or newer. iOS 18 and up; iPhone and iPad. No third-party packages.

## Where things are

| | |
|---|---|
| `ChicagoRail/` | The app target: its entry point and icon |
| `ChicagoRailPackage/Sources/ChicagoRailKit` | The API, times, waits, statuses, wording and saved places. Foundation only; the app and the widgets share it |
| `ChicagoRailPackage/Sources/ChicagoRailFeature` | The screens, in SwiftUI, and the map, in MapKit |
| `ChicagoRailPackage/Sources/ChicagoRailFixtures` | Recorded API answers, for tests and previews |
| `ChicagoRailPackage/Sources/ChicagoRailWidgetViews` | What the widgets and Live Activity look like |
| `ChicagoRailWidget/`, `ChicagoRailIntents/` | The widgets and Live Activity themselves, and their refresh button |
| `ChicagoRailUITests/` | Walks through every screen with the recorded answers and takes pictures |
| `Config/` | Build settings and entitlements |
| `scripts/build-map-shapes.mts` | Rebuilds the map's lines from the website's |

## Checking it

On any machine with Swift, the Kit and its tests: `cd ChicagoRailPackage && swift test`.

Everything else needs a Mac. Every push runs `.github/workflows/ios.yml`, which builds the app, runs all the tests and keeps the UI tests' pictures as the `screens` artifact.

To see the app as the UI tests do, add launch arguments to the scheme: `-fixtures YES`, and any of those in `Launch.swift`.
