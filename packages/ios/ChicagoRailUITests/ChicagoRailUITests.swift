import XCTest

/// Walks through every screen with recorded answers from one moment (see `Launch`), and keeps a picture of each
@MainActor
final class ChicagoRailUITests: XCTestCase {
    private var app = XCUIApplication()
    /// Before the name of each picture: "dark-"
    private var prefix = ""

    override func setUp() async throws {
        continueAfterFailure = true
        XCUIDevice.shared.orientation = .portrait
    }

    // MARK: Every screen, light and dark

    func testScreensInLight() { walkThrough("light") }
    func testScreensInDark() { walkThrough("dark") }

    private func walkThrough(_ appearance: String) {
        prefix = "\(appearance)-"
        let look = ["-appearance", appearance]

        launch(look)
        see("Plan a trip")
        see("Live trains")
        seeRow(" to Aurora, next stop")
        attach("home-first")

        launch(look + ["-saved", "YES"])
        see("Your trains")
        seeRow("arrives")
        attach("home-saved")

        open("?from=NAPERVILLE", look)
        seeRow("Train 1251 to Aurora, BNSF, 5:40 PM, in 31 minutes, 22 minutes late")
        attach("station-metra")

        open("?from=40380", look)
        seeRow("Blue Line to")
        attach("station-l")

        open("?from=CUS&to=NAPERVILLE", look)
        seeRow("Next: Train 1265, leaves 5:12 PM, in 3 minutes, 2 minutes late")
        attach("trip")

        open("?train=BNSF_BN1251_V2_B&service_date=2026-12-23", look)
        see("22 min late")
        attach("train-late")
        app.swipeUp()
        attach("train-late-stops")

        open("?train=93282618180&service_date=2026-12-23", look)
        see("Loop and back")
        XCTAssertFalse(app.staticTexts.containing(contains("late")).firstMatch.exists, "The L is never late")
        attach("train-l")

        open("?train=BNSF_BN1267_V2_B&service_date=2026-12-23", look)
        see("Canceled")
        attach("train-canceled")
    }

    // MARK: Finding things

    func testSearchOpensAStation() {
        launch()
        app.textFields["Find a station, train or line"].tap()
        see("Downtown")
        attach("search-empty")
        app.typeText("naper")
        attach("search")
        app.buttons.containing(contains("Naperville")).firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Naperville"].waitForExistence(timeout: 5))
        app.buttons["Save station"].tap()
        XCTAssertTrue(app.buttons["Saved"].waitForExistence(timeout: 3))
        // Back to the start, where it's now listed
        app.swipeFromLeftEdge()
        see("Your trains")
        attach("home-after-saving")
    }

    func testPlanningATrip() {
        launch()
        app.buttons["Plan a trip"].tap()
        let from = app.textFields["From"]
        XCTAssertTrue(from.waitForExistence(timeout: 5))
        from.tap()
        app.typeText("union")
        app.buttons.containing(contains("Chicago Union Station")).firstMatch.tap()
        see("Direct trains go to")
        attach("plan-to")
        app.textFields["To"].tap()
        app.typeText("naper")
        app.buttons.containing(contains("Naperville")).firstMatch.tap()
        seeRow("Next: Train 1265")
        app.buttons["Swap stations"].tap()
        XCTAssertTrue(app.buttons["From: Naperville"].waitForExistence(timeout: 5))
        attach("trip-swapped")
        app.buttons["Save trip"].tap()
        XCTAssertTrue(app.buttons["Saved"].waitForExistence(timeout: 3))
    }

    func testStationsNearby() {
        launch()
        app.buttons["Stations near me"].tap()
        see("Near you")
        XCTAssertTrue(app.buttons.containing(contains("Chicago Union Station")).firstMatch.waitForExistence(timeout: 5))
        attach("nearby")
    }

    func testListsAndSettings() {
        launch()
        app.buttons.matching(NSPredicate(format: "label ENDSWITH ', Live trains'")).firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Live trains"].waitForExistence(timeout: 5))
        seeRow("next stop")
        attach("live-trains")
        app.navigationBars.buttons.firstMatch.tap()

        app.buttons["Settings"].tap()
        see("Not affiliated with Metra or CTA.")
        attach("settings")
        app.buttons["Done"].tap()

        app.swipeUp()
        app.swipeUp()
        app.buttons.containing(contains("alerts")).firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Alerts"].waitForExistence(timeout: 5))
        attach("alerts")
    }

    // MARK: Harder conditions

    func testOffline() {
        prefix = "offline-"
        launch(["-offline", "YES", "-saved", "YES"])
        see("You’re offline")
        attach("home")
        open("?from=NAPERVILLE", ["-offline", "YES"])
        see("You’re offline")
        XCTAssertTrue(app.buttons["Try again"].exists)
        attach("station")
    }

    func testNotFound() {
        open("?train=NOPE&service_date=2026-12-23")
        see("Not in the schedule")
        attach("train-not-found")
    }

    func testLargeText() {
        prefix = "large-"
        let large = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL"]
        launch(large + ["-saved", "YES"])
        see("Your trains")
        attach("home")
        open("?from=NAPERVILLE", large)
        seeRow("Train 1251")
        attach("station")
        open("?from=40380", large)
        seeRow("Blue Line to")
        attach("station-l")
        open("?from=CUS&to=NAPERVILLE", large)
        seeRow("Next: Train 1265")
        attach("trip")
        open("?train=BNSF_BN1251_V2_B&service_date=2026-12-23", large)
        see("22 min late")
        attach("train")
    }

    func testOnItsSide() {
        XCUIDevice.shared.orientation = .landscapeLeft
        prefix = "landscape-"
        launch(["-saved", "YES"])
        see("Your trains")
        attach("home")
        open("?train=BNSF_BN1251_V2_B&service_date=2026-12-23")
        see("22 min late")
        attach("train")
    }

    // MARK: -

    private func launch(_ arguments: [String] = []) {
        app.terminate()
        app = XCUIApplication()
        app.launchArguments = ["-fixtures", "YES"] + arguments
        app.launch()
    }

    private func open(_ query: String, _ arguments: [String] = []) {
        launch(["-open", "https://chicagorail.app/\(query)"] + arguments)
    }

    private func contains(_ text: String) -> NSPredicate { NSPredicate(format: "label CONTAINS %@", text) }

    /// A text or anything else that reads exactly so
    private func see(_ text: String, file: StaticString = #filePath, line: UInt = #line) {
        let element = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", text)).firstMatch
        XCTAssertTrue(element.waitForExistence(timeout: 10), "No “\(text)”", file: file, line: line)
    }

    /// A row whose sentence has this in it
    private func seeRow(_ text: String, file: StaticString = #filePath, line: UInt = #line) {
        let element = app.descendants(matching: .any).matching(contains(text)).firstMatch
        XCTAssertTrue(element.waitForExistence(timeout: 10), "No “\(text)”", file: file, line: line)
    }

    /// Kept even when the test passes, so the workflow can save it
    private func attach(_ name: String) {
        // The sheet and the map settle first
        Thread.sleep(forTimeInterval: 1.5)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = prefix + name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

extension XCUIApplication {
    /// The system's own way back
    fileprivate func swipeFromLeftEdge() {
        let start = coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.8))
        start.press(forDuration: 0.05, thenDragTo: coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.8)))
    }
}
