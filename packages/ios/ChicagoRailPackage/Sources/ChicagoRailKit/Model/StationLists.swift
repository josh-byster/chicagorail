import Foundation

extension Sequence<Station> {
    /// By name, with the streets that are only numbers after the rest: few look for "103rd St." first
    public func byName() -> [Station] {
        map { (station: $0, isNumbered: $0.name.first?.isNumber ?? false) }
            .sorted { a, b in
                guard a.isNumbered == b.isNumbered else { return b.isNumbered }
                let order = a.station.name.compare(b.station.name, options: [.numeric, .caseInsensitive])
                return order == .orderedSame ? a.station.id < b.station.id : order == .orderedAscending
            }
            .map(\.station)
    }

    /// The closest few, with how far off they are ("0.4 mi"). None when they're all a long way from here.
    public func nearest(to place: Coordinate, limit: Int) -> [(station: Station, away: String)] {
        map { (station: $0, miles: $0.coordinate.distance(to: place) / 1609.344) }
            .filter { $0.miles <= 25 }
            .sorted { $0.miles < $1.miles }
            .prefix(limit)
            .map { ($0.station, miles($0.miles)) }
    }
}

/// "0.4 mi", "12 mi"
private func miles(_ miles: Double) -> String {
    guard miles < 9.95 else { return "\(Int(miles.rounded())) mi" }
    let tenths = Swift.max(1, Int((miles * 10).rounded()))
    return "\(tenths / 10).\(tenths % 10) mi"
}
