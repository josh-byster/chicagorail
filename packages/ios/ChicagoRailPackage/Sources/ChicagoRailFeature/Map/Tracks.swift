import ChicagoRailKit
import MapKit

/// Metra's and the L's lines on the ground, from `Resources/network.json` (see `scripts/build-map-shapes.mts`)
struct Network: Decodable {
    let metra: [MetraLine]
    let l: [Stretch]
    /// The stations at the outer ends of Metra's lines
    let termini: [String]

    struct MetraLine: Decodable {
        let line: String
        /// Its shapes, for each of `TrackDetail.metraFrom`
        let detail: [[Path]]
    }

    /// Track that lines share, running side by side in this order
    struct Stretch: Decodable {
        let lines: [String]
        let path: Path
    }

    struct Path: Decodable {
        let points: [MKMapPoint]

        init(from decoder: any Decoder) throws {
            // lon, lat, lon, lat…
            let numbers = try decoder.singleValueContainer().decode([Double].self)
            points = stride(from: 0, to: numbers.count - 1, by: 2).map {
                MKMapPoint(CLLocationCoordinate2D(latitude: numbers[$0 + 1], longitude: numbers[$0]))
            }
        }
    }

    static let bundled: Network = {
        let url = Bundle.module.url(forResource: "network", withExtension: "json")!
        return try! JSONDecoder().decode(Network.self, from: Data(contentsOf: url))
    }()
}

/// How the lines are drawn at a zoom. Zooms are the website map's: each doubles the size, and 9 shows the city and
/// its suburbs.
struct TrackDetail: Equatable {
    /// Which of a Metra line's shapes: smoother the farther out
    let metra: Int
    /// The zoom the L's side-by-side lines are spaced for; nil when it isn't drawn
    let laneZoom: Double?

    /// With the whole of Metra on screen the L is only scraps around downtown
    static let lFrom = 9.0
    private static let metraFrom = [0, 9, 11.0]
    private static let lanesFrom = [lFrom, 10, 11, 12, 13, 14, 15]

    init(zoom: Double) {
        metra = Self.metraFrom.lastIndex { $0 <= zoom } ?? 0
        laneZoom = Self.lanesFrom.last { $0 <= zoom }.map { $0 + 0.5 }
    }

    /// Grows from `z8` to `z14` points between those zooms, faster toward the end
    static func width(_ z8: Double, _ z14: Double, at zoom: Double) -> Double {
        let share = (pow(1.5, min(14, max(8, zoom)) - 8) - 1) / (pow(1.5, 6) - 1)
        return z8 + (z14 - z8) * share
    }

    /// Every train is the same size, whoever runs it
    static func train(at zoom: Double) -> Double { width(10, 22, at: zoom).rounded() }

    /// Map points to a point on screen
    static func scale(at zoom: Double) -> Double { MKMapSize.world.width / (512 * pow(2, zoom)) }

    static func zoom(of rect: MKMapRect, width: Double) -> Double {
        guard width > 0, rect.width > 0 else { return 0 }
        return log2(MKMapSize.world.width / 512 / (rect.width / width))
    }
}

/// One line at one level of detail
struct TrackShapes {
    let lineID: String
    let paths: [[MKMapPoint]]

    static func metra(_ detail: TrackDetail) -> [TrackShapes] {
        Network.bundled.metra.map { line in
            TrackShapes(lineID: line.line, paths: line.detail[detail.metra].map(\.points))
        }
    }

    /// Each of the L's lines, moved over to its own lane where it shares track
    static func l(_ detail: TrackDetail) -> [TrackShapes] {
        guard let zoom = detail.laneZoom else { return [] }
        let lane = TrackDetail.width(1.2, 4.4, at: zoom) * TrackDetail.scale(at: zoom)
        var paths: [String: [[MKMapPoint]]] = [:]
        for stretch in Network.bundled.l {
            for (index, line) in stretch.lines.enumerated() {
                let place = Double(index) - Double(stretch.lines.count - 1) / 2
                paths[line, default: []].append(moved(stretch.path.points, by: place * lane))
            }
        }
        return paths.map { TrackShapes(lineID: $0.key, paths: $0.value) }.sorted { $0.lineID < $1.lineID }
    }

    /// The path this far to its right
    static func moved(_ path: [MKMapPoint], by distance: Double) -> [MKMapPoint] {
        guard distance != 0, path.count > 1 else { return path }
        func normal(_ a: MKMapPoint, _ b: MKMapPoint) -> (x: Double, y: Double) {
            let length = max(1e-9, a.distance(to: b, scale: 1))
            return (-(b.y - a.y) / length, (b.x - a.x) / length)
        }
        return path.indices.map { i in
            let before = i > 0 ? normal(path[i - 1], path[i]) : normal(path[0], path[1])
            let after = i < path.count - 1 ? normal(path[i], path[i + 1]) : before
            let sum = (x: before.x + after.x, y: before.y + after.y)
            let length = max(0.5, (sum.x * sum.x + sum.y * sum.y).squareRoot())
            // Farther out at a bend, so the lanes stay as far apart, but not much farther at a sharp one
            let reach = min(1.6, 2 / length)
            return MKMapPoint(x: path[i].x + sum.x / length * distance * reach, y: path[i].y + sum.y / length * distance * reach)
        }
    }

    /// The point on the track closest to a train that's reported near it, so it's drawn on its line however much
    /// that has been smoothed. Farther than `reach` it stays where it is.
    func nearest(to point: MKMapPoint, reach: Double) -> MKMapPoint {
        var best = point
        var closest = reach
        for path in paths {
            for (a, b) in zip(path, path.dropFirst()) {
                let (dx, dy) = (b.x - a.x, b.y - a.y)
                let along = ((point.x - a.x) * dx + (point.y - a.y) * dy) / max(1e-9, dx * dx + dy * dy)
                let t = min(1, max(0, along))
                let candidate = MKMapPoint(x: a.x + dx * t, y: a.y + dy * t)
                let distance = candidate.distance(to: point, scale: 1)
                if distance < closest { (best, closest) = (candidate, distance) }
            }
        }
        return best
    }
}

extension MKMapPoint {
    /// In map points divided by `scale`, not meters
    func distance(to other: MKMapPoint, scale: Double) -> Double {
        ((x - other.x) * (x - other.x) + (y - other.y) * (y - other.y)).squareRoot() / scale
    }

    init(_ coordinate: Coordinate) {
        self.init(CLLocationCoordinate2D(coordinate))
    }
}

extension CLLocationCoordinate2D {
    init(_ coordinate: Coordinate) {
        self.init(latitude: coordinate.latitude, longitude: coordinate.longitude)
    }
}

/// A line's track as MapKit draws it
final class LineOverlay: MKMultiPolyline {
    var lineID = ""

    static func make(_ shapes: TrackShapes) -> LineOverlay {
        let overlay = LineOverlay(shapes.paths.map { MKPolyline(points: $0, count: $0.count) })
        overlay.lineID = shapes.lineID
        return overlay
    }

    var isL: Bool { Line.bundled(lineID)?.isL ?? false }
}
