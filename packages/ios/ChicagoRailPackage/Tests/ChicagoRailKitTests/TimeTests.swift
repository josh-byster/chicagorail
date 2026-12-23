import ChicagoRailKit
import ChicagoRailFixtures
import Foundation
import Testing

@Suite struct TimeTests {
    let now = at("2026-11-27T17:00:00-06:00")

    @Test(arguments: [
        (0, "Now", "Now"), (0.9, "Now", "Now"), (-3, "Now", "Now"), (1, "1 min", "in 1 min"),
        (4.99, "4 min", "in 4 min"), (60, "1 hr", "in 1 hr"), (65, "1 hr 5 min", "in 1 hr 5 min"),
    ])
    func waits(minutes: Double, text: String, phrase: String) {
        let wait = Wait(until: now.adding(minutes: minutes), now: now)
        #expect(wait.text == text)
        #expect(wait.phrase == phrase)
    }

    @Test func aWaitSplitsIntoNumbersAndUnits() {
        #expect(Wait(until: now.adding(minutes: 65), now: now).parts.map(\.number) == ["1", "5"])
        #expect(Wait(until: now.adding(minutes: 65), now: now).parts.map(\.unit) == ["hr", "min"])
        #expect(Wait(until: now, now: now).parts.isEmpty)
    }

    @Test func aWaitSaysWhenItNextReadsDifferently() throws {
        let train = now.adding(minutes: 4.5)
        let change = try #require(Wait(until: train, now: now).changesAt)
        #expect(Wait(until: train, now: change.addingTimeInterval(-0.01)).text == "4 min")
        #expect(Wait(until: train, now: change).text == "3 min")
        #expect(abs(change.timeIntervalSince(now) - 30) < 0.01)
        #expect(Wait(until: now, now: now).changesAt == nil)
    }

    /// "Today", chosen yesterday on a screen that's still open, isn't yesterday
    @Test func aChosenDayThatIsOverGivesWayToToday() {
        let today = ServiceDay(containing: now)
        #expect(ServiceDay.showing(nil, now: now) == today)
        #expect(ServiceDay.showing(today.adding(days: -1), now: now) == today)
        #expect(ServiceDay.showing(today.adding(days: 1), now: now) == today.adding(days: 1))
    }

    @Test func clockTimesAreChicagos() {
        #expect(ChicagoTime.clock(at("2026-11-27T23:42:00Z")) == "5:42 PM")
        #expect(ChicagoTime.clock(at("2026-11-28T06:05:59Z")) == "12:05 AM")
        #expect(ChicagoTime.clock(at("2026-07-01T17:00:00Z")) == "12:00 PM")
        #expect(ChicagoTime.clockDigits(at("2026-07-01T17:00:00Z")) == "12:00")
    }

    @Test(arguments: ["Asia/Tokyo", "Pacific/Honolulu", "Europe/London"])
    func aPhoneInAnotherZoneSaysTheSame(zone: String) {
        let home = NSTimeZone.default
        NSTimeZone.default = TimeZone(identifier: zone)!
        defer { NSTimeZone.default = home }
        // 11:30 PM on the 27th in Chicago; already the 28th in Tokyo and London
        let night = at("2026-11-28T05:30:00Z")
        let day = ServiceDay(containing: night)
        #expect(day.rawValue == "2026-11-27")
        #expect(day.label(now: night) == "Today")
        #expect(day.adding(days: 1).label(now: night) == "Tomorrow")
        #expect(day.adding(days: 3).label(now: night) == "Monday, November 30")
        #expect(day.dateLabel(now: night) == "Today" && day.shortDateLabel(now: night) == "Today")
        #expect(day.adding(days: 1).dateLabel(now: night) == "Saturday, November 28")
        #expect(day.adding(days: 1).shortDateLabel(now: night) == "Sat, Nov 28")
        #expect(day.adding(days: 3).shortLabel(now: night) == "Nov 30")
        #expect(ServiceDay(containing: day.noon) == day)
        #expect(ChicagoTime.clock(night) == "11:30 PM")
        #expect(Direction.likely(now: night) == .outbound)
    }

    @Test func aRideSaysAMOrPMOnce() {
        let noon = Fixtures.now.adding(minutes: -309)
        #expect(ChicagoTime.ends(noon.adding(minutes: 5), noon.adding(minutes: 11)) == ("12:05", "12:11 PM"))
        #expect(ChicagoTime.ends(noon.adding(minutes: -5), noon.adding(minutes: 11)) == ("11:55 AM", "12:11 PM"))
    }

    @Test func daysAreRealDates() throws {
        #expect(ServiceDay(rawValue: "2026-02-30") == nil)
        #expect(ServiceDay(rawValue: "2026-2-3") == nil)
        #expect(ServiceDay(rawValue: "soon") == nil)
        #expect(ServiceDay(rawValue: "2028-02-28")?.adding(days: 1).rawValue == "2028-02-29")
        #expect(ServiceDay(rawValue: "2026-12-31")?.adding(days: 1).rawValue == "2027-01-01")
        #expect(try #require(ServiceDay(rawValue: "2026-12-31")) < #require(ServiceDay(rawValue: "2027-01-01")))
    }

    /// Clocks go forward on March 8, 2026, and back on November 1
    @Test(arguments: ["2026-03-08", "2026-11-01"])
    func daysThatArentTwentyFourHoursLong(date: String) throws {
        let day = try #require(ServiceDay(rawValue: date))
        #expect(ServiceDay(containing: day.noon) == day)
        #expect(ServiceDay(containing: day.adding(days: 1).noon) == day.adding(days: 1))
        #expect(day.adding(days: 1).adding(days: -1) == day)
        #expect(ChicagoTime.clock(day.noon) == "12:00 PM")
    }

    @Test func waitsAcrossAClockChangeAreRealMinutes() {
        // 1:50 AM to 3:05 AM on the night 2 o'clock is skipped is a quarter of an hour
        let before = at("2026-03-08T01:50:00-06:00")
        let after = at("2026-03-08T03:05:00-05:00")
        #expect(Wait(until: after, now: before).text == "15 min")
        #expect(ChicagoTime.clock(after) == "3:05 AM")
        // 1:30 comes twice when clocks go back, an hour apart
        let first = at("2026-11-01T01:30:00-05:00")
        let second = at("2026-11-01T01:30:00-06:00")
        #expect(ChicagoTime.clock(first) == ChicagoTime.clock(second))
        #expect(Wait(until: second, now: first).text == "1 hr")
    }

    @Test(arguments: [(3, Direction.outbound), (4, .inbound), (11, .inbound), (12, .outbound), (18, .outbound)])
    func ridersHeadDowntownInTheMorning(hour: Int, direction: Direction) {
        #expect(Direction.likely(now: at("2026-11-27T00:30:00-06:00").adding(minutes: Double(hour) * 60)) == direction)
    }
}
