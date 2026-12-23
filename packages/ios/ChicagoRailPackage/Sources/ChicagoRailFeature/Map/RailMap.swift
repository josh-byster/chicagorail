import ChicagoRailKit
import MapKit
import SwiftUI

/// The lines, stations and live trains over a muted map. MapKit's own view rather than SwiftUI's `Map`: about a
/// hundred trains glide on it at once, and what's drawn depends on how close it is.
struct RailMap: UIViewRepresentable {
    let metraTrains: [Vehicle]
    let lTrains: [Vehicle]
    /// Whose trains are where they were a while ago
    let oldTrains: [Agency]
    let stations: [Station]
    /// Nil to stay as it is
    let focus: MapFocus?
    let rider: Coordinate?
    let locateRequests: Int
    /// What covers its edges
    let insets: UIEdgeInsets
    /// What sits on it, where no name can go
    let covers: [CGRect]
    let open: (Screen) -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.colorScheme) private var scheme

    func makeCoordinator() -> MapDrawing { MapDrawing() }

    func makeUIView(context: Context) -> MKMapView {
        let map = MKMapView()
        let style = MKStandardMapConfiguration(elevationStyle: .flat, emphasisStyle: .muted)
        style.pointOfInterestFilter = .excludingAll
        map.preferredConfiguration = style
        map.isPitchEnabled = false
        map.isRotateEnabled = false
        map.showsCompass = false
        map.insetsLayoutMarginsFromSafeArea = false
        map.register(TrainMarkView.self, forAnnotationViewWithReuseIdentifier: TrainMarkView.reuseID)
        map.register(StationMarkView.self, forAnnotationViewWithReuseIdentifier: StationMarkView.reuseID)
        context.coordinator.attach(map)
        return map
    }

    func updateUIView(_ map: MKMapView, context: Context) {
        let drawing = context.coordinator
        drawing.open = open
        drawing.canGlide = !reduceMotion
        drawing.setDark(scheme == .dark)
        drawing.setInsets(insets, covers: covers)
        drawing.setStations(stations)
        if let focus { drawing.setFocus(focus) }
        drawing.setTrains(metraTrains + lTrains, old: oldTrains)
        drawing.setRider(rider, locateRequests: locateRequests)
    }

    static func dismantleUIView(_ map: MKMapView, coordinator: MapDrawing) { coordinator.stop() }
}
