import ChicagoRailKit
import Foundation
import Testing

@Suite struct StationTests {
    private func title(_ name: String) -> String { StationRef(id: "1", name: name).title }

    @Test func titles() {
        #expect(title("Northbrook") == "Northbrook Station")
        #expect(title("Millennium Station") == "Millennium Station")
        #expect(title("Damen (Blue)") == "Damen Station")
        #expect(title("Harlem (Blue - O'Hare Branch)") == "Harlem Station")
        // Metra's own brackets aren't lines
        #expect(title("47th St. (Kenwood)") == "47th St. (Kenwood) Station")
    }

    @Test func distances() {
        let place = Coordinate(latitude: 41.8790, longitude: -87.6390)
        #expect(place.distance(to: place) == 0)
        #expect(abs(place.distance(to: Coordinate(latitude: 41.8799, longitude: -87.6390)) - 100) < 1)
        #expect(abs(place.distance(to: Coordinate(latitude: 41.8790, longitude: -87.6378)) - 99) < 1)
    }

    /// Two Metra stations are called Lake Forest, and the L has several called Damen
    @Test func stationsWithOneNameAreToldApart() throws {
        let named = { (name: String) in Station.bundled.filter { $0.name.hasPrefix(name) }.map(\.subtitle) }
        #expect(Set(named("Lake Forest")) == ["Metra · UP-N", "Metra · MD-N"])
        #expect(Set(named("Damen")).isSuperset(of: ["L · Blue", "L · Brown"]))
        #expect(try #require(Station.bundled.first { $0.id == "41320" }).subtitle.hasPrefix("L · Red"))
    }

    @Test func knowsMetraFromTheL() {
        #expect(StationRef(id: "40380", name: "").isL)
        #expect(!StationRef(id: "35TH", name: "").isL)
        #expect(!StationRef(id: "", name: "").isL)
        #expect(Station.bundled.count { $0.isL } == 143)
        #expect(Station.bundled.count { !$0.isL } == 241)
    }

    @Test func findsWhatRidersType() {
        let all = Station.bundled
        #expect(all.matching("ogilvie").first?.id == "OTC")
        #expect(all.matching("ogilvie").first?.matchedAlias("ogilvie") == "Ogilvie")
        #expect(all.matching("union station").first?.id == "CUS")
        #expect(all.first { $0.id == "NAPERVILLE" }?.matchedAlias("naper") == nil)
        #expect(all.matching("  O’HARE ").first?.name.contains("O'Hare") == true)
        #expect(all.matching("naper").map(\.id) == ["NAPERVILLE"])
        #expect(all.matching("cus").first?.id == "CUS")
        #expect(all.matching(" - ").isEmpty)
    }

    @Test(arguments: [
        ("Mount Prospect", "MTPROSPECT"), ("Prospect Heights", "PROSPECTHG"), ("Franklin Par", "FRANKLIN"),
        ("LaSalle Street Station", "LSS"), ("Naperville station", "NAPERVILLE"), ("Naperville, IL", "NAPERVILLE"),
        ("Union Station, Chicago", "CUS"),
    ])
    func findsNamesWrittenOut(typed: String, id: String) {
        #expect(Station.bundled.matching(typed).first?.id == id)
    }

    @Test func numberedStreetsComeAfterNames() {
        let names = Station.bundled.byName().map(\.name)
        let firstNumbered = names.firstIndex { $0.first!.isNumber } ?? 0
        #expect(names.first == "Adams/Wabash" && firstNumbered > 300)
        #expect(names[firstNumbered...].allSatisfy { $0.first!.isNumber })
        #expect(names.firstIndex { $0.hasPrefix("18th") }! < names.firstIndex { $0.hasPrefix("103rd") }!)
    }

    @Test func theNearestSayHowFar() throws {
        let naperville = try #require(Station.bundled.first { $0.id == "NAPERVILLE" })
        let near = Station.bundled.nearest(to: naperville.coordinate, limit: 3)
        #expect(near.map(\.station.id).first == "NAPERVILLE" && near.count == 3)
        #expect(near[0].away == "0.1 mi")
        // From New York there's nothing near
        #expect(Station.bundled.nearest(to: Coordinate(latitude: 40.75, longitude: -73.98), limit: 3).isEmpty)
    }

    @Test func aWordNoNameHasFindsNothing() {
        #expect(Station.bundled.matching("Naperville Mall").isEmpty)
    }

    @Test func everyLineOfEveryStationIsKnown() {
        #expect(Line.bundled.count == 19)
        #expect(Station.bundled.flatMap(\.lineIDs).allSatisfy { Line.bundled($0) != nil })
        #expect(Line.bundled("Brn")?.badge == "Brown")
        #expect(Line.bundled("Brn")?.agency == .cta)
        #expect(Line.bundled("UP-NW")?.agency == .metra)
    }
}

@Suite struct LineColorTests {
    @Test(arguments: [("FFE600", LineColor.Ink.black), ("29C233", .black), ("550E0C", .white), ("0042A8", .white)])
    func inkIsWhicheverReadsBetter(hex: String, ink: LineColor.Ink) throws {
        let color = try #require(LineColor(hex: hex))
        #expect(color.ink == ink)
        #expect(color.hex == hex)
        #expect(LineColor(hex: "#" + hex.lowercased()) == color)
    }

    @Test(arguments: ["", "FFF", "GGGGGG", "+12345", "1234567"])
    func isNothingElse(hex: String) {
        #expect(LineColor(hex: hex) == nil)
    }
}
