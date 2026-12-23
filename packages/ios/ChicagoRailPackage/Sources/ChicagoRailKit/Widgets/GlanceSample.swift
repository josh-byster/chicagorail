import Foundation

extension Glance {
    /// Made up, for the widget gallery before anything is saved
    public static func sampleStation(now: Date) -> Glance {
        let trains = [("BNSF", "Aurora", 4.0), ("MD-N", "Fox Lake", 11), ("SWS", "Manhattan", 19), ("MD-W", "Elgin", 26),
                      ("HC", "Joliet", 34), ("BNSF", "Aurora", 41), ("NCS", "Antioch", 49)]
        return Glance(
            place: .station(SavedStation(id: "CUS", name: "Chicago Union Station")),
            trains: trains.enumerated().map { index, train in
                sample(index, line: train.0, to: train.1, minutes: train.2, now: now)
            },
            isLive: true, generatedAt: now
        )
    }

    /// Made up, for the widget gallery before anything is saved
    public static func sampleTrip(now: Date) -> Glance {
        Glance(
            place: .trip(SavedTrip(
                from: SavedStation(id: "CUS", name: "Chicago Union Station"),
                to: SavedStation(id: "NAPERVILLE", name: "Naperville")
            )),
            trains: [4.0, 19, 34, 49].enumerated().map { index, minutes in
                sample(index, line: "BNSF", to: "Aurora", minutes: minutes, ride: 42, now: now)
            },
            isLive: true, generatedAt: now
        )
    }

    private static func sample(
        _ index: Int, line: String, to destination: String, minutes: Double, ride: Double? = nil, now: Date
    ) -> GlanceTrain {
        let leaves = now.addingTimeInterval(minutes * 60 + 20)
        return GlanceTrain(
            run: RunID(tripID: "sample-\(index)", day: ServiceDay(containing: now)), stopSequence: 1,
            line: LineBadge(.bundled(line) ?? Line(id: line, name: line, badge: line, color: .unknown)), isL: false,
            destination: destination, direction: .outbound, timing: Timing(scheduled: leaves, status: .onTime),
            arrival: ride.map { Timing(scheduled: leaves.addingTimeInterval($0 * 60), status: .onTime) }
        )
    }
}
