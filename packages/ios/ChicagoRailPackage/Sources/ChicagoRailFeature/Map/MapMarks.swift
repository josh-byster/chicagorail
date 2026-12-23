import ChicagoRailKit
import MapKit
import SwiftUI

/// A train on the map, moving between where it was reported and where it is now
final class TrainMark: MKPointAnnotation {
    var vehicle: Vehicle
    private var glide: (from: MKMapPoint, to: MKMapPoint, start: Double, seconds: Double)?

    init(_ vehicle: Vehicle, at point: MKMapPoint) {
        self.vehicle = vehicle
        super.init()
        coordinate = point.coordinate
    }

    var isMoving: Bool { glide != nil }

    /// Takes as long to get there as the next report will take to come, so a moving train never stands still
    func move(to point: MKMapPoint, at time: Double, seconds: Double) {
        let from = MKMapPoint(coordinate)
        // Too far to have been traveled since: it was somewhere else all along
        guard seconds > 0, from.distance(to: point, scale: 1) < 30_000, from.distance(to: point, scale: 1) > 1 else {
            glide = nil
            coordinate = point.coordinate
            return
        }
        glide = (from, point, time, seconds)
    }

    /// `least`: the shortest step worth drawing, in map points
    func step(at time: Double, least: Double) {
        guard let glide else { return }
        let t = min(1, (time - glide.start) / glide.seconds)
        let point = MKMapPoint(
            x: glide.from.x + (glide.to.x - glide.from.x) * t, y: glide.from.y + (glide.to.y - glide.from.y) * t
        )
        guard t >= 1 || point.distance(to: MKMapPoint(coordinate), scale: 1) >= least else { return }
        coordinate = point.coordinate
        if t >= 1 { self.glide = nil }
    }
}

/// The front of a train on a flat tile of its line's color, with a gap around it that sets it off from its line
final class TrainMarkView: MKAnnotationView {
    static let reuseID = "train"
    var open: (() -> Void)?

    override init(annotation: (any MKAnnotation)?, reuseIdentifier: String?) {
        super.init(annotation: annotation, reuseIdentifier: reuseIdentifier)
        // Taps are the map's to sort out: marks are small and close together
        isEnabled = false
        displayPriority = .required
        collisionMode = .none
        isAccessibilityElement = true
        accessibilityTraits = .button
    }

    @available(*, unavailable) required init?(coder: NSCoder) { fatalError("Not from a nib") }

    func show(_ line: Line, size: Double, isDark: Bool) {
        image = Self.image(line, size: size, isDark: isDark)
    }

    override func accessibilityActivate() -> Bool {
        open?()
        return open != nil
    }

    private static var images: [String: UIImage] = [:]

    private static func image(_ line: Line, size: Double, isDark: Bool) -> UIImage {
        let key = "\(line.id) \(size) \(isDark)"
        if let image = images[key] { return image }
        let gap = 1.5
        let bounds = CGRect(x: 0, y: 0, width: size + 2 * gap, height: size + 2 * gap)
        let color = isDark ? line.color.softened : line.color
        let image = UIGraphicsImageRenderer(bounds: bounds).image { _ in
            UIColor(hex: isDark ? 0x1B1B1D : 0xFFFFFF).setFill()
            UIBezierPath(roundedRect: bounds, cornerRadius: size * 0.28 + gap).fill()
            UIColor(color).setFill()
            UIBezierPath(roundedRect: bounds.insetBy(dx: gap, dy: gap), cornerRadius: size * 0.28).fill()
            // Too small to make out, it would only be a smudge
            guard size >= 14 else { return }
            let symbol = UIImage(systemName: "tram.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: size * 0.56, weight: .medium))?
                .withTintColor(color.ink == .black ? .black : .white, renderingMode: .alwaysOriginal)
            if let symbol {
                symbol.draw(at: CGPoint(x: bounds.midX - symbol.size.width / 2, y: bounds.midY - symbol.size.height / 2))
            }
        }
        images[key] = image
        return image
    }
}

final class StationMark: MKPointAnnotation {
    let station: Station

    init(_ station: Station) {
        self.station = station
        super.init()
        coordinate = CLLocationCoordinate2D(station.coordinate)
    }
}

/// A station's dot, with its name beside it when there's room
final class StationMarkView: MKAnnotationView {
    static let reuseID = "station"
    enum Look: Equatable {
        case dot(Double)
        /// The one that's open
        case marked
    }

    var open: (() -> Void)?
    private let dot = UIView()
    private let name = UILabel()

    override init(annotation: (any MKAnnotation)?, reuseIdentifier: String?) {
        super.init(annotation: annotation, reuseIdentifier: reuseIdentifier)
        isEnabled = false
        displayPriority = .required
        collisionMode = .none
        frame = CGRect(x: 0, y: 0, width: 20, height: 20)
        addSubview(dot)
        addSubview(name)
        isAccessibilityElement = true
        accessibilityTraits = .button
        registerForTraitChanges([UITraitUserInterfaceStyle.self]) { (view: StationMarkView, _: UITraitCollection) in view.recolor() }
    }

    @available(*, unavailable) required init?(coder: NSCoder) { fatalError("Not from a nib") }

    func show(_ station: Station, _ look: Look) {
        let size = switch look { case .dot(let size): size; case .marked: 17.0 }
        let isMarked = look == .marked
        dot.bounds.size = CGSize(width: size, height: size)
        dot.center = CGPoint(x: bounds.midX, y: bounds.midY)
        dot.layer.cornerRadius = size / 2
        dot.layer.borderWidth = isMarked ? 4.5 : max(1, size * 0.18)
        name.text = station.shortName
        name.font = .systemFont(ofSize: isMarked ? 13 : 11.5, weight: isMarked ? .bold : .medium)
        name.sizeToFit()
        placeName()
        zPriority = isMarked ? .max : .min
        accessibilityLabel = "\(station.name) station"
        recolor()
    }

    /// Where its name goes, in the order they're tried
    enum Side: CaseIterable { case right, left, below, above }

    struct NamePlace: Equatable {
        let side: Side
        /// More than it usually is from the dot
        let gap: Double
    }

    /// Nil when there's no room for it
    var namePlace: NamePlace? {
        didSet { if namePlace != oldValue { placeName() } }
    }

    private func placeName() {
        name.isHidden = namePlace == nil
        if let namePlace { name.frame = nameFrame(namePlace).offsetBy(dx: bounds.midX, dy: bounds.midY) }
    }

    /// Where its name would be, around its center
    func nameFrame(_ place: NamePlace) -> CGRect {
        let size = name.bounds.size
        let away = dot.bounds.width / 2 + 3 + place.gap
        let origin = switch place.side {
        case .right: CGPoint(x: away + 1, y: -size.height / 2)
        case .left: CGPoint(x: -away - 1 - size.width, y: -size.height / 2)
        case .below: CGPoint(x: -size.width / 2, y: away)
        case .above: CGPoint(x: -size.width / 2, y: -away - size.height)
        }
        return CGRect(origin: origin, size: size)
    }

    private func recolor() {
        let isDark = traitCollection.userInterfaceStyle == .dark
        let isMarked = dot.layer.borderWidth == 4.5
        let ground = UIColor(hex: isDark ? 0x1B1B1D : 0xFFFFFF)
        dot.backgroundColor = ground
        dot.layer.borderColor = UIColor(hex: isDark ? (isMarked ? 0xFFFFFF : 0xA8A8AD) : (isMarked ? 0x18181B : 0x4A4A50)).cgColor
        name.textColor = UIColor(hex: isDark ? 0xF4F4F5 : 0x18181B)
    }

    override func accessibilityActivate() -> Bool {
        open?()
        return open != nil
    }
}
