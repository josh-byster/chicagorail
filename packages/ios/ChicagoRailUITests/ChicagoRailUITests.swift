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
        seeRow("Live trains, 70")
        attach("home")
        app.buttons["Live trains, 70"].tap()
        seeRow("Train 1257 to Brookfield")
        attach("live-trains")

        open("?from=NAPERVILLE", look)
        seeRow("Train 1251 to Aurora, BNSF, 5:40 PM, in 31 minutes, 22 minutes late")
        attach("station-metra")

        open("?from=40380", look)
        seeRow("Blue Line to")
        attach("station-l")

        open("?from=CUS&to=NAPERVILLE", look)
        seeRow("Next: Train 1265, departs 5:12 PM, in 3 minutes, 2 minutes late")
        attach("trip")

        // Another day is named by its date
        open("?from=CUS&to=NAPERVILLE&date=2026-12-24", look)
        see("More trains")
        XCTAssertTrue(app.buttons["Day: Thursday, December 24"].exists)
        attach("trip-tomorrow")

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
        see("All stations")
        attach("search-empty")
        // Only pressing it asks where the rider is
        app.buttons["Stations near me"].firstMatch.tap()
        see("Near you")
        attach("search-near")
        app.typeText("naper")
        attach("search")
        app.buttons.matching(contains("Naperville, Metra")).firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Naperville"].waitForExistence(timeout: 5))
        // Back to the start, and next time it's offered first
        app.swipeFromLeftEdge()
        see("Plan a trip")
        app.textFields["Find a station, train or line"].tap()
        see("Recent")
        attach("search-recent")
    }

    func testPlanningATrip() {
        launch()
        app.buttons["Plan a trip"].tap()
        let from = app.textFields["From"]
        XCTAssertTrue(from.waitForExistence(timeout: 5))
        from.tap()
        app.typeText("union")
        app.buttons.matching(contains("Chicago Union Station, Metra")).firstMatch.tap()
        see("Direct trains go to")
        attach("plan-to")
        app.textFields["To"].tap()
        app.typeText("naper")
        app.buttons.matching(contains("Naperville, Metra")).firstMatch.tap()
        seeRow("Next: Train 1265")
        app.buttons["Swap stations"].tap()
        XCTAssertTrue(app.buttons["From: Naperville"].waitForExistence(timeout: 5))
        attach("trip-swapped")
    }

    func testStationsNearby() {
        launch()
        app.buttons["Stations near me"].tap()
        XCTAssertTrue(app.navigationBars["Near you"].waitForExistence(timeout: 5))
        seeRow("NCS to Antioch")
        attach("nearby")
    }

    func testAlertsAndSettings() {
        launch()
        app.buttons["Settings"].tap()
        see("Not affiliated with Metra or CTA.")
        attach("settings")
        app.buttons["Done"].tap()

        app.buttons.matching(contains("Alerts, ")).firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Alerts"].waitForExistence(timeout: 5))
        attach("alerts")
    }

    func testBackFromAStationReturnsToTheTrain() {
        open("?train=BNSF_BN1251_V2_B&service_date=2026-12-23")
        see("22 min late")
        app.swipeUp()
        app.buttons.matching(contains("Lisle, ")).firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Lisle"].waitForExistence(timeout: 5))
        app.navigationBars.buttons.firstMatch.tap()
        seeRow("Fairview Ave., ")
        attach("train-after-back")
    }

    /// A station on the map, opened from a train, is a step further like any other
    func testBackFromAStationOnTheMapReturnsToTheTrain() throws {
        open("?train=BNSF_BN1251_V2_B&service_date=2026-12-23")
        see("22 min late")
        Thread.sleep(forTimeInterval: 2)
        let mark = app.buttons["Aurora station"].firstMatch
        XCTAssertTrue(mark.waitForExistence(timeout: 10))
        XCTAssertLessThan(mark.frame.midY, app.windows.firstMatch.frame.height * 0.45, "The stops ahead are above the sheet")
        // The map sorts out taps itself
        mark.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(app.navigationBars["Aurora"].waitForExistence(timeout: 5))
        seeName("Aurora")
        attach("map-station")
        app.navigationBars.buttons.firstMatch.tap()
        see("22 min late")
        attach("map-station-back")
    }

    /// Going from train to train on the map isn't a step further
    func testBackFromAnotherTrainOnTheMapClosesIt() {
        open("?train=BNSF_BN1251_V2_B&service_date=2026-12-23")
        see("22 min late")
        Thread.sleep(forTimeInterval: 2)
        let mark = app.buttons["Train 1284 to Chicago Union Station"].firstMatch
        XCTAssertTrue(mark.waitForExistence(timeout: 10))
        mark.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        see("3 min early")
        seeRow("Leaves Aurora 5:05 PM, gets to Chicago Union Station 6:17 PM")
        attach("train-from-train")
        app.navigationBars.buttons.firstMatch.tap()
        see("Plan a trip")
    }

    func testTrainsThatHaveLeftFoldIntoALine() {
        open("?from=CUS&to=NAPERVILLE")
        seeRow("Next: Train 1265")
        let line = app.buttons["5 trains already on the way"]
        XCTAssertTrue(line.waitForExistence(timeout: 5))
        XCTAssertEqual(line.value as? String, "Collapsed")
        XCTAssertLessThan(line.frame.maxY, app.staticTexts["Next train"].frame.minY)
        let row = app.buttons.matching(contains("Train 1251, on its way")).firstMatch
        XCTAssertFalse(row.exists)
        line.tap()
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertEqual(line.value as? String, "Expanded")
        attach("trip-left-half")
        app.swipeUp()
        attach("trip-left")
        // Still open after looking at one of them
        row.tap()
        see("from Chicago Union Station")
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertEqual(line.value as? String, "Expanded")
    }

    func testATripOnSeveralLinesNamesThem() {
        open("?from=CUS&to=WESTERNAVE")
        seeRow("Next: Train ")
        app.buttons["1 train already on the way"].tap()
        seeRow("Train 113, NCS, on its way")
        attach("trip-shared-half")
        app.swipeUp()
        seeRow(", MD-W, departs")
        attach("trip-shared")
    }

    /// What a widget or Live Activity opens, whatever is on screen at the time
    func testWidgetLinks() {
        launch()
        app.buttons["Settings"].tap()
        see("Not affiliated with Metra or CTA.")

        tapWidget("?from=NAPERVILLE")
        XCTAssertTrue(app.navigationBars["Naperville"].waitForExistence(timeout: 10))
        seeRow("Train 1251 to Aurora")
        tapWidget("?from=CUS&to=NAPERVILLE")
        seeRow("Next: Train 1265")
        tapWidget("?train=BNSF_BN1251_V2_B&service_date=2026-12-23")
        see("22 min late")
        tapWidget("?train=BNSF_BN1284_V2_B&service_date=2026-12-23")
        see("3 min early")
        attach("train-early")
        tapWidget("?from=40380")
        seeRow("Blue Line to")
    }

    private func tapWidget(_ query: String) {
        XCUIDevice.shared.system.open(URL(string: "chicagorail://open\(query)")!)
        let confirm = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Open"]
        if confirm.waitForExistence(timeout: 2) { confirm.tap() }
    }

    // MARK: Harder conditions

    func testOffline() {
        prefix = "offline-"
        launch(["-offline", "YES"])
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
        launch(large)
        see("Plan a trip")
        attach("home")
        open("?from=NAPERVILLE", large)
        seeRow("to Aurora, BNSF")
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
        app.swipeUp()
        attach("train-scrolled")
    }

    // MARK: Every shape of screen. The workflow runs this one on a small iPhone and an iPad too.

    func testLayouts() {
        for (name, orientation) in [("portrait", UIDeviceOrientation.portrait), ("landscape", .landscapeLeft)] {
            XCUIDevice.shared.orientation = orientation
            prefix = "\(name)-"
            launch()
            see("Plan a trip")
            attach("home")
            open("?from=NAPERVILLE")
            seeRow("to Aurora, BNSF")
            // Its name is on it, whatever the shape
            seeName("Naperville")
            attach("station")
            open("?from=40380")
            seeRow("Blue Line to")
            attach("station-l")
            open("?from=CUS&to=NAPERVILLE")
            seeRow("Next: Train 1265")
            attach("trip")
            open("?train=BNSF_BN1251_V2_B&service_date=2026-12-23")
            see("22 min late")
            attach("train")
        }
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

    /// A station's name on its own screen, not only as what its bar is called
    private func seeName(_ name: String, file: StaticString = #filePath, line: UInt = #line) {
        let isSeen = app.staticTexts.matching(identifier: name).allElementsBoundByIndex.contains { $0.isHittable }
        XCTAssertTrue(isSeen, "“\(name)” isn’t on the screen", file: file, line: line)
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
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = prefix + name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

extension XCUIApplication {
    /// The system's own way back
    fileprivate func swipeFromLeftEdge() {
        let start = coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: 0.8))
        start.press(forDuration: 0.05, thenDragTo: coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.8)))
    }
}
