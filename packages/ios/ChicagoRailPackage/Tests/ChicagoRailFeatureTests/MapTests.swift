@testable import ChicagoRailFeature
import ChicagoRailFixtures
import ChicagoRailKit
import MapKit
import Testing

@MainActor
@Suite struct MapTests {
    @Test func everyLineIsDrawnAtEveryZoom() {
        for zoom in stride(from: 7.0, through: 17, by: 0.5) {
            let detail = TrackDetail(zoom: zoom)
            #expect(TrackShapes.metra(detail).count == 11)
            #expect(TrackShapes.metra(detail).allSatisfy { Line.bundled($0.lineID) != nil && !$0.paths.isEmpty })
            #expect(TrackShapes.l(detail).count == (zoom < TrackDetail.lFrom ? 0 : 8))
        }
        #expect(Network.bundled.termini.count == 11)
    }

    @Test func lanesRunBesideEachOther() {
        let path = [MKMapPoint(x: 0, y: 0), MKMapPoint(x: 100, y: 0), MKMapPoint(x: 100, y: 100)]
        let moved = TrackShapes.moved(path, by: 10)
        #expect(moved[0].y == 10 && moved[2].x == 90)
        // Still 10 away from both legs at the corner
        #expect(abs(moved[1].x - 90) < 0.01 && abs(moved[1].y - 10) < 0.01)
        #expect(TrackShapes.moved(path, by: 0)[1].x == 100)
    }

    @Test func trainsAreDrawnOnTheirLine() {
        let shapes = TrackShapes(lineID: "BNSF", paths: [[MKMapPoint(x: 0, y: 0), MKMapPoint(x: 100, y: 0)]])
        #expect(shapes.nearest(to: MKMapPoint(x: 40, y: 8), reach: 10).y == 0)
        #expect(shapes.nearest(to: MKMapPoint(x: 40, y: 80), reach: 10).y == 80)
    }

    @Test func aTrainIsMovedOnlyWhenItCanBeSeen() async throws {
        let vehicles = try await RailAPI(transport: FixtureTransport(), clock: Fixtures.clock).vehicles(.metra).vehicles
        let vehicle = try #require(vehicles.first)
        let start = MKMapPoint(vehicle.coordinate)
        let mark = TrainMark(vehicle, at: start)
        func moved() -> Double { MKMapPoint(mark.coordinate).x - start.x }
        mark.move(to: MKMapPoint(x: start.x + 100, y: start.y), at: 0, seconds: 10)
        mark.step(at: 0.5, least: 10)
        #expect(abs(moved()) < 0.1)
        mark.step(at: 1.5, least: 10)
        #expect(abs(moved() - 15) < 0.1)
        // It always gets there
        mark.step(at: 10, least: 1000)
        #expect(abs(moved() - 100) < 0.1 && !mark.isMoving)
    }

    @Test func theLsTrainsAreAsBigAsMetras() async throws {
        let api = RailAPI(transport: FixtureTransport(), clock: Fixtures.clock)
        let metra = try #require(try await api.vehicles(.metra).vehicles.first)
        let l = try #require(try await api.vehicles(.cta).vehicles.first)
        let map = MKMapView(frame: CGRect(x: 0, y: 0, width: 390, height: 800))
        map.register(TrainMarkView.self, forAnnotationViewWithReuseIdentifier: TrainMarkView.reuseID)
        let drawing = MapDrawing()
        drawing.attach(map)
        defer { drawing.stop() }
        var sizes: [CGFloat] = []
        for meters in [80_000.0, 20_000, 5000, 1500] {
            map.setRegion(MKCoordinateRegion(
                center: CLLocationCoordinate2D(latitude: 41.88, longitude: -87.63), latitudinalMeters: meters, longitudinalMeters: meters
            ), animated: false)
            drawing.mapViewDidChangeVisibleRegion(map)
            func size(_ vehicle: Vehicle) -> CGFloat? {
                drawing.mapView(map, viewFor: TrainMark(vehicle, at: MKMapPoint(vehicle.coordinate)))?.image?.size.width
            }
            let metras = try #require(size(metra))
            #expect(size(l) == metras)
            sizes.append(metras)
        }
        #expect(sizes.first! < sizes.last!)
    }

    @Test func zoomIsTheWebsites() {
        let rect = MKMapRect(origin: MKMapPoint(), size: MKMapSize(width: MKMapSize.world.width / 512, height: 1))
        #expect(abs(TrackDetail.zoom(of: rect, width: 512) - 9) < 0.001)
    }
}

@MainActor
@Suite struct NavigatorTests {
    @Test func openingRaisesALoweredSheet() {
        let navigator = Navigator()
        navigator.height = .low
        navigator.open(.station("CUS"))
        #expect(navigator.height == .half)
        navigator.open(.station("CUS"))
        #expect(navigator.path == [.station("CUS")])
        navigator.start(.train("1", day: nil))
        #expect(navigator.path == [.train("1", day: nil)])
    }

    /// Back closes the train, however many were looked at on the map
    @Test func aTrainOpenedFromATrainTakesItsPlace() {
        let navigator = Navigator()
        navigator.open(.station("CUS"))
        navigator.open(.train("1", day: nil))
        navigator.open(.train("2", day: nil))
        navigator.open(.train("3", day: nil))
        #expect(navigator.path == [.station("CUS"), .train("3", day: nil)])
        // Still where the rider gets on
        #expect(navigator.ride.from == "CUS")
        // A station is a step further, and so is a train from there
        navigator.open(.station("LISLE"))
        navigator.open(.train("4", day: nil))
        #expect(navigator.path == [.station("CUS"), .train("3", day: nil), .station("LISLE"), .train("4", day: nil)])
    }

    /// The map would set off to the last trip's before the new one says where it goes
    @Test func theMapKnowsATripsEndsAsItOpens() {
        let navigator = Navigator()
        navigator.start(.trip(from: "CUS", to: "NAPERVILLE"))
        #expect(navigator.shownTrip == ["CUS", "NAPERVILLE"])
        navigator.open(.trip(from: "OTC", to: nil))
        #expect(navigator.shownTrip == ["OTC"])
    }

    @Test func searchingTakesTheWholeSheet() {
        let navigator = Navigator()
        navigator.isSearching = true
        #expect(navigator.height == .full)
        navigator.isSearching = false
        #expect(navigator.height == .half)
    }
}
