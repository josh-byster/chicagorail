# The iPhone app

Read `README.md` for the layout, the root `CLAUDE.md` for the correctness rules (they apply here), and `packages/frontend/DESIGN.md` for the design.

## Rules

- What to say about a train, station or time is decided in `ChicagoRailKit`, with a test there; screens only show it. So the app, its widgets and its Live Activity can't disagree.
- `rail.api.clock.now`, never `Date()`; show times with `ChicagoTime` and days with `ServiceDay`. Wrap views that follow the clock in `Clocked`.
- An L train is coming or scheduled, never late or on time.
- Trains open by `RunID`.
- On a trip, the trains that have left are one folded line at the top, then alerts as another, then the next train, then later ones. Nothing goes between "Next train" and the train.
- Where trains of more than one line make a trip, every row names the line: "MD-N 2103", not "Train 2103".
- The wait is a step larger than its row, no more: 30 points on the next train, 22 on the rest, 36 on the train's own screen.
- Another day is called by its date, not "Tomorrow", except where it's chosen.
- A row about a train is quiet: its line's color only in its `LineBar`, one time, and how it's running only when it's off schedule; VoiceOver still says the scheduled time. A progress bar is only for the trains already on the way on a trip: a train's own screen has its stops.
- Lists of trains show every train. A round dot only ever means live; a line is a small bar: `LineBar` beside what's about one, `LineBars` for a station's.
- Flat: colors from `Palette`, no gradients, materials, blur or shadows. A line's color is only ever a thin accent (`LineBar`, `LineBars`, `RunBar`, the stop diagram): never a filled block, badge or header, and never behind text. Only a train's marker on a line is a small tile, the L's as big as Metra's. How a train is running is colored text, not a pill.
- The start page is search and a line for each other way in. Going somewhere from a screen, the map included, adds to the path so that Back returns; only a link starts over, and a train opened from another train takes its place.
- Motion explains a change and stops under Reduce Motion. Nothing loops.
- Every row reads as one sentence to VoiceOver (`Spoken.swift`), and works at the largest text sizes: check `isAccessibilitySize` where things sit side by side.
- `@Observable` only for what's shared (`Rail`, `Navigator`, `Live`); otherwise `@State` in the view. No view models. No third-party packages.
- Bundle ids and the app group must not change: people have the app.

## Checking

`swift test` in `ChicagoRailPackage` covers the Kit on Linux. SwiftUI only builds on a Mac: push, and `.github/workflows/ios.yml` builds, tests and keeps pictures of every screen. Look at them.
