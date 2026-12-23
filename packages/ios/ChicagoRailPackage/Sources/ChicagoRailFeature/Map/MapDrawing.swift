import ChicagoRailKit
import MapKit

/// Keeps what's drawn on the map right for its zoom, what's open and where the trains are
@MainActor
final class MapDrawing: NSObject, MKMapViewDelegate, UIGestureRecognizerDelegate {
    var open: (Screen) -> Void = { _ in }
    /// Trains move smoothly; otherwise each report puts them in their new place
    var canGlide = true

    private weak var map: MKMapView?
    private var link: CADisplayLink?
    private var isDark = false
    private var insets = UIEdgeInsets.zero
    private var covers: [CGRect] = []
    private var zoom = 0.0
    private var detail: TrackDetail?
    /// The track drawn now, by line, for keeping trains on it
    private var shapes: [String: TrackShapes] = [:]
    private var overlays: [LineOverlay] = []
    /// Apple's map, faded into the app's own neutrals so the lines are what's seen
    private let veil = MKPolygon(points: [
        MKMapPoint(x: 0, y: 0), MKMapPoint(x: MKMapSize.world.width, y: 0),
        MKMapPoint(x: MKMapSize.world.width, y: MKMapSize.world.height), MKMapPoint(x: 0, y: MKMapSize.world.height),
    ], count: 4)
    private var stations: [String: StationMark] = [:]
    private var trains: [RunID: TrainMark] = [:]
    private var vehicles: [Vehicle] = []
    private var old: [Agency] = []
    private var focus = MapFocus.everything
    /// Set while it's yet to be framed, as before the first layout
    private var needsFraming = true
    private var riderDot: MKPointAnnotation?
    private var locateRequests = 0

    func attach(_ map: MKMapView) {
        self.map = map
        map.delegate = self
        map.addOverlay(veil, level: .aboveLabels)
        let tap = UITapGestureRecognizer(target: self, action: #selector(tapped))
        tap.delegate = self
        map.addGestureRecognizer(tap)
        let link = CADisplayLink(target: self, selector: #selector(tick))
        link.preferredFrameRateRange = CAFrameRateRange(minimum: 15, maximum: 30, preferred: 30)
        link.isPaused = true
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    /// The display link holds on to this until it's told to stop
    func stop() { link?.invalidate() }

    // MARK: What it's given

    func setDark(_ isDark: Bool) {
        guard isDark != self.isDark else { return }
        self.isDark = isDark
        if let renderer = map?.renderer(for: veil) as? MKPolygonRenderer {
            renderer.fillColor = veilColor
            renderer.setNeedsDisplay()
        }
        restyleLines()
        for mark in trains.values { style(mark) }
    }

    func setInsets(_ insets: UIEdgeInsets, covers: [CGRect]) {
        self.covers = covers
        guard insets != self.insets, let map else { return }
        self.insets = insets
        map.layoutMargins = insets
        // It opens before its size is known, and turning the phone changes what fits
        needsFraming = needsFraming || focus == .everything && !hasLookedAround
        frameIfNeeded()
    }

    func setStations(_ all: [Station]) {
        guard all.count != stations.count || all.contains(where: { stations[$0.id]?.station != $0 }) else { return }
        map?.removeAnnotations(Array(stations.values))
        stations = Dictionary(all.map { ($0.id, StationMark($0)) }) { first, _ in first }
        placeStations()
    }

    func setFocus(_ focus: MapFocus) {
        guard focus != self.focus else { return }
        needsFraming = needsFraming || focus.key != self.focus.key
        self.focus = focus
        restyleLines()
        for mark in trains.values { style(mark) }
        placeStations()
        frameIfNeeded()
    }

    /// `old`: whose trains haven't been heard from for a while. They stay where they were last seen, faintly.
    func setTrains(_ vehicles: [Vehicle], old: [Agency]) {
        guard vehicles != self.vehicles || old != self.old else { return }
        (self.vehicles, self.old) = (vehicles, old)
        placeTrains()
    }

    func setRider(_ rider: Coordinate?, locateRequests: Int) {
        guard let map, let rider else { return }
        let dot = riderDot ?? MKPointAnnotation()
        dot.coordinate = CLLocationCoordinate2D(rider)
        if riderDot == nil {
            dot.title = "You"
            riderDot = dot
            map.addAnnotation(dot)
        }
        if locateRequests != self.locateRequests {
            self.locateRequests = locateRequests
            show([MKMapPoint(rider)], animated: true)
        }
    }

    // MARK: Framing

    /// The rider has moved the map since it was last framed
    private var hasLookedAround = false

    private func frameIfNeeded() {
        guard needsFraming, let map, map.bounds.width > 0, insets != .zero else { return }
        needsFraming = false
        hasLookedAround = false
        let places = focus.stationIDs.compactMap { stations[$0]?.station.coordinate }
        let train = focus.train.flatMap { trains[$0]?.vehicle.coordinate }
        show((places + [train, focus.rider].compactMap(\.self)).map { MKMapPoint($0) }, animated: detail != nil && map.window != nil)
    }

    /// These places, or without any, all of Metra
    private func show(_ points: [MKMapPoint], animated: Bool) {
        guard let map else { return }
        var rect = points.reduce(MKMapRect.null) { $0.union(MKMapRect(origin: $1, size: MKMapSize(width: 1, height: 1))) }
        if rect.isNull {
            rect = Network.bundled.metra.flatMap { $0.detail[0] }.flatMap(\.points)
                .reduce(MKMapRect.null) { $0.union(MKMapRect(origin: $1, size: MKMapSize(width: 1, height: 1))) }
        }
        // One station alone is shown with its neighborhood
        let least = 5000 * MKMapPointsPerMeterAtLatitude(41.88)
        rect = rect.insetBy(dx: min(0, (rect.width - least) / 2), dy: min(0, (rect.height - least) / 2))
        map.setVisibleMapRect(rect, edgePadding: UIEdgeInsets(top: 16, left: 24, bottom: 20, right: 32), animated: animated)
    }

    func mapViewDidChangeVisibleRegion(_ map: MKMapView) {
        if map.bounds.width > 0, needsFraming { frameIfNeeded() }
        if map.isBeingTouched { hasLookedAround = true }
        let zoom = TrackDetail.zoom(of: map.visibleMapRect, width: map.bounds.width)
        // A little change isn't worth drawing for
        guard abs(zoom - self.zoom) > 0.12 else { return }
        self.zoom = zoom
        let detail = TrackDetail(zoom: zoom)
        if detail != self.detail {
            self.detail = detail
            layTrack(detail)
            placeTrains(gliding: false)
        } else {
            restyleLines()
            for mark in trains.values { style(mark) }
        }
        placeStations()
    }

    func mapView(_ map: MKMapView, regionDidChangeAnimated animated: Bool) { nameStations() }

    // MARK: Lines

    private func layTrack(_ detail: TrackDetail) {
        guard let map else { return }
        let l = TrackShapes.l(detail)
        let metra = TrackShapes.metra(detail)
        shapes = Dictionary(uniqueKeysWithValues: (l + metra).map { ($0.lineID, $0) })
        let old = overlays
        overlays = (l + metra).map(LineOverlay.make)
        // The L is under Metra
        map.addOverlays(overlays, level: .aboveLabels)
        // Once the new ones have been drawn, so the lines don't blink
        Task { [weak map] in
            try? await Task.sleep(for: .milliseconds(250))
            map?.removeOverlays(old)
        }
    }

    func mapView(_ map: MKMapView, rendererFor overlay: any MKOverlay) -> MKOverlayRenderer {
        guard let line = overlay as? LineOverlay else {
            let renderer = MKPolygonRenderer(polygon: veil)
            renderer.fillColor = veilColor
            return renderer
        }
        let renderer = MKMultiPolylineRenderer(multiPolyline: line)
        renderer.lineCap = .round
        renderer.lineJoin = .round
        style(renderer, line)
        return renderer
    }

    private var veilColor: UIColor { UIColor(hex: isDark ? 0x0F0F11 : 0xF6F6F8).withAlphaComponent(isDark ? 0.72 : 0.6) }

    private func restyleLines() {
        for overlay in overlays {
            guard let renderer = map?.renderer(for: overlay) as? MKMultiPolylineRenderer else { continue }
            style(renderer, overlay)
            renderer.setNeedsDisplay()
        }
    }

    private func style(_ renderer: MKMultiPolylineRenderer, _ overlay: LineOverlay) {
        let color = Line.bundled(overlay.lineID)?.color ?? .unknown
        renderer.strokeColor = UIColor(isDark ? color.softened : color)
        renderer.lineWidth = overlay.isL ? TrackDetail.width(1.1, 3.6, at: zoom) : TrackDetail.width(2.4, 5.5, at: zoom)
        renderer.alpha = isLit(overlay.lineID) ? (overlay.isL ? lOpacity : 1) : 0.2
    }

    private func isLit(_ lineID: String) -> Bool { focus.lineIDs.isEmpty || focus.lineIDs.contains(lineID) }

    /// The L fades in as the map gets close
    private var lOpacity: Double { min(1, max(0, (zoom - TrackDetail.lFrom) / 0.6 + 0.2)) }

    // MARK: Stations

    /// How large a station's dot is; nil when it isn't shown
    private func look(_ station: Station) -> StationMarkView.Look? {
        let isAsked = focus.stationIDs.contains(station.id)
        if isAsked, focus.train == nil { return .marked }
        if isAsked { return .dot(max(7, TrackDetail.width(6, 11, at: zoom))) }
        if station.isL { return zoom >= 11 ? .dot(TrackDetail.width(3, 9, at: zoom)) : nil }
        if zoom >= 9.6 { return .dot(TrackDetail.width(4, 11, at: zoom)) }
        return Network.bundled.termini.contains(station.id) ? .dot(5) : nil
    }

    private func placeStations() {
        guard let map else { return }
        let shown = Set(map.annotations.compactMap { ($0 as? StationMark)?.station.id })
        var added: [StationMark] = []
        var removed: [StationMark] = []
        for mark in stations.values {
            let look = look(mark.station)
            if look != nil, !shown.contains(mark.station.id) { added.append(mark) }
            if look == nil, shown.contains(mark.station.id) { removed.append(mark) }
            if let look, let view = map.view(for: mark) as? StationMarkView { style(view, mark, look) }
        }
        map.removeAnnotations(removed)
        map.addAnnotations(added)
        nameStations()
    }

    private func style(_ view: StationMarkView, _ mark: StationMark, _ look: StationMarkView.Look) {
        view.show(mark.station, look)
        view.alpha = isOnLitLine(mark.station) ? 1 : 0.35
        view.open = { [weak self] in self?.open(.station(mark.station.id)) }
    }

    /// On a line that's asked about, or nothing is
    private func isOnLitLine(_ station: Station) -> Bool {
        focus.lineIDs.isEmpty || !Set(focus.lineIDs).isDisjoint(with: station.lineIDs)
    }

    /// Once everything that's changing now has, which can ask for it several times over
    private func nameStations() {
        guard !isNaming else { return }
        isNaming = true
        Task {
            isNaming = false
            placeNames()
        }
    }

    private var isNaming = false

    /// Names as many stations as fit without running into each other, the ones asked about first
    private func placeNames() {
        guard let map else { return }
        let visible = map.bounds.inset(by: UIEdgeInsets(top: 0, left: insets.left, bottom: insets.bottom, right: 0)).insetBy(dx: 4, dy: 4)
        // Off the trains too, though one can still glide under a name before it's placed again. The others are faint
        // beside the one that's followed.
        let obstacles = trains.values.filter { focus.train == nil || $0.vehicle.id == focus.train }
        let covered = obstacles.map { train in
            let center = map.convert(train.coordinate, toPointTo: map)
            let size = map.view(for: train)?.bounds.size ?? CGSize(width: 20, height: 20)
            return CGRect(x: center.x - size.width / 2, y: center.y - size.height / 2, width: size.width, height: size.height)
        }
        var taken = covered + covers
        let marks = stations.values.compactMap { mark -> (mark: StationMark, view: StationMarkView, rank: Int)? in
            guard let view = map.view(for: mark) as? StationMarkView else { return nil }
            return rank(mark.station).map { (mark: mark, view: view, rank: $0) }
        }
        for item in marks.sorted(by: { ($0.rank, $0.mark.station.id) < ($1.rank, $1.mark.station.id) }) {
            let center = map.convert(item.mark.coordinate, toPointTo: map)
            // The end of a line often has a train standing on it: there its name can go a little farther off
            let gaps: [Double] = item.rank <= 2 && focus.train == nil ? [0, 6, 12] : [0]
            let frames = gaps.flatMap { gap in
                StationMarkView.Side.allCases.map { side in
                    let place = StationMarkView.NamePlace(side: side, gap: gap)
                    return (place: place, frame: item.view.nameFrame(place).offsetBy(dx: center.x, dy: center.y).insetBy(dx: -2, dy: -1))
                }
            }
            let inside = visible.contains(center) ? frames.filter { visible.contains($0.frame) } : []
            // What was asked about is named even if it covers something, other than the train that's followed
            let place = inside.first { place in !taken.contains { $0.intersects(place.frame) } }
                ?? (item.rank == 0 ? inside.first { place in focus.train == nil || !covered.contains { $0.intersects(place.frame) } } : nil)
            item.view.namePlace = place?.place
            if let place { taken.append(place.frame) }
        }
        for mark in stations.values where rank(mark.station) == nil {
            (map.view(for: mark) as? StationMarkView)?.namePlace = nil
        }
    }

    /// Who gets to be named first; nil for a station that isn't at this zoom
    private func rank(_ station: Station) -> Int? {
        if focus.stationIDs.contains(station.id) {
            return station.id == focus.stationIDs.first || station.id == focus.stationIDs.last ? 0 : zoom >= 9.6 ? 1 : nil
        }
        guard isOnLitLine(station) else { return nil }
        if zoom < 10.6 { return Network.bundled.termini.contains(station.id) && focus.lineIDs.isEmpty ? 2 : nil }
        if !station.isL { return 3 }
        return zoom >= 12.25 ? 4 : nil
    }

    // MARK: Trains

    /// The place on the drawn track nearest to where a train says it is
    private func place(_ vehicle: Vehicle) -> MKMapPoint {
        let point = MKMapPoint(vehicle.coordinate)
        return shapes[vehicle.line.id]?.nearest(to: point, reach: 24 * TrackDetail.scale(at: min(zoom, 12))) ?? point
    }

    private func placeTrains(gliding: Bool = true) {
        guard let map, detail != nil else { return }
        let now = CACurrentMediaTime()
        let shown = vehicles.filter { !$0.line.isL || detail?.laneZoom != nil }
        let ids = Set(shown.map(\.id))
        let gone = trains.filter { !ids.contains($0.key) }
        for id in gone.keys { trains[id] = nil }
        map.removeAnnotations(Array(gone.values))
        var added: [TrainMark] = []
        for vehicle in shown {
            if let mark = trains[vehicle.id] {
                let hasMoved = mark.vehicle.coordinate != vehicle.coordinate
                mark.vehicle = vehicle
                if hasMoved || !gliding {
                    mark.move(to: place(vehicle), at: now, seconds: gliding && canGlide ? RailAPI.Refresh.vehicles.seconds : 0)
                }
                style(mark)
            } else {
                let mark = TrainMark(vehicle, at: place(vehicle))
                trains[vehicle.id] = mark
                added.append(mark)
            }
        }
        map.addAnnotations(added)
        nameStations()
        link?.isPaused = !trains.values.contains(where: \.isMoving)
    }

    @objc private func tick(_ link: CADisplayLink) {
        // Most are drawn too small and move too slowly for each frame to show: only a step that can be seen is taken
        let least = TrackDetail.scale(at: zoom) / Double(map?.traitCollection.displayScale ?? 2)
        for mark in trains.values { mark.step(at: link.timestamp, least: least) }
        link.isPaused = !trains.values.contains(where: \.isMoving)
    }

    private func style(_ mark: TrainMark) {
        guard let view = map?.view(for: mark) as? TrainMarkView else { return }
        style(view, mark)
    }

    private func style(_ view: TrainMarkView, _ mark: TrainMark) {
        let line = mark.vehicle.line
        let isOpen = focus.train == mark.vehicle.id
        let size = isOpen ? 28 : line.isL ? TrackDetail.width(8, 17, at: zoom).rounded() : TrackDetail.width(10, 22, at: zoom).rounded()
        view.show(line, size: size, isDark: isDark)
        let isBright = focus.train == nil && isLit(line.id) && !old.contains(line.agency)
        view.alpha = isOpen ? 1 : isBright ? (line.isL ? lOpacity : 1) : 0.3
        view.zPriority = isOpen ? .max : MKAnnotationViewZPriority(rawValue: line.isL ? 550 : 600)
        view.accessibilityLabel = "\(mark.vehicle.title) to \(mark.vehicle.train.headsign)"
        view.open = { [weak self, id = mark.vehicle.id] in self?.open(.train(id)) }
    }

    func mapView(_ map: MKMapView, viewFor annotation: any MKAnnotation) -> MKAnnotationView? {
        if let mark = annotation as? TrainMark {
            let view = map.dequeueReusableAnnotationView(withIdentifier: TrainMarkView.reuseID, for: mark)
            if let view = view as? TrainMarkView { style(view, mark) }
            return view
        }
        if let mark = annotation as? StationMark {
            let view = map.dequeueReusableAnnotationView(withIdentifier: StationMarkView.reuseID, for: mark)
            if let view = view as? StationMarkView { style(view, mark, look(mark.station) ?? .dot(5)) }
            return view
        }
        let view = MKUserLocationView(annotation: annotation, reuseIdentifier: "rider")
        view.isEnabled = false
        return view
    }

    func mapView(_ map: MKMapView, didAdd views: [MKAnnotationView]) {
        if views.contains(where: { $0 is StationMarkView }) { nameStations() }
    }

    // MARK: Tapping

    /// How far from a finger a mark can be
    private static let reach = 26.0

    @objc private func tapped(_ gesture: UITapGestureRecognizer) {
        guard let map else { return }
        let finger = gesture.location(in: map)
        func distance(_ annotation: any MKAnnotation) -> Double {
            let point = map.convert(annotation.coordinate, toPointTo: map)
            return hypot(point.x - finger.x, point.y - finger.y)
        }
        let train = trains.values.map { ($0, distance($0)) }.min { $0.1 < $1.1 }
        let station = stations.values.filter { look($0.station) != nil }.map { ($0, distance($0)) }.min { $0.1 < $1.1 }
        // A train is what people aim for, so a station has to be clearly closer
        if let train, train.1 < Self.reach, train.1 < (station?.1 ?? .infinity) + 10 {
            open(.train(train.0.vehicle.id))
        } else if let station, station.1 < Self.reach {
            open(.station(station.0.station.id))
        }
    }

    func gestureRecognizer(_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
}

extension MKMapView {
    fileprivate var isBeingTouched: Bool {
        (subviews.first?.gestureRecognizers ?? []).contains { [.began, .changed, .ended].contains($0.state) }
    }
}

extension Duration {
    fileprivate var seconds: Double { Double(components.seconds) }
}
