import Foundation

/// A station a rider keeps, with enough to list it before anything loads.
public struct SavedStation: StationNamed, Codable, Hashable, Identifiable {
    public let id: String
    public let name: String
    /// Empty for one saved by an old version of the app, until the station list loads
    public let lineIDs: [String]

    public init(id: String, name: String, lineIDs: [String] = []) {
        self.id = id
        self.name = name
        self.lineIDs = lineIDs
    }

    public init(_ station: Station) {
        self.init(id: station.id, name: station.name, lineIDs: station.lineIDs)
    }

    /// "L · Red, Purple", "Metra · BNSF"
    public var subtitle: String { Agency(ofStation: id).subtitle(lineIDs: lineIDs) }
}

/// An origin and a destination, one way.
public struct SavedTrip: Codable, Hashable, Identifiable, Sendable {
    public let origin: SavedStation
    public let destination: SavedStation

    public init(from origin: SavedStation, to destination: SavedStation) {
        self.origin = origin
        self.destination = destination
    }

    public var id: ID { ID(from: origin.id, to: destination.id) }

    public struct ID: Hashable, Codable, Sendable {
        public let from, to: String

        public init(from: String, to: String) {
            self.from = from
            self.to = to
        }
    }
}

/// Where saved things are kept: `UserDefaults` in the app, memory in tests.
public protocol KeyValueStore: Sendable {
    func data(forKey key: String) -> Data?
    func set(_ data: Data, forKey key: String)
}

/// Defaults the app shares with its widgets, or with a nil suite the app's own.
public struct DefaultsStore: KeyValueStore {
    public static let appGroup = DefaultsStore(suite: "group.com.chicagorail.app")
    public static let appOnly = DefaultsStore(suite: nil)

    private let suite: String?

    public init(suite: String?) {
        self.suite = suite
    }

    private var defaults: UserDefaults { UserDefaults(suiteName: suite) ?? .standard }

    public func data(forKey key: String) -> Data? { defaults.data(forKey: key) }
    public func set(_ data: Data, forKey key: String) { defaults.set(data, forKey: key) }
}

public final class MemoryStore: KeyValueStore, @unchecked Sendable {
    private let lock = NSLock()
    private var values: [String: Data]

    public init(_ values: [String: Data] = [:]) {
        self.values = values
    }

    public func data(forKey key: String) -> Data? { lock.withLock { values[key] } }
    public func set(_ data: Data, forKey key: String) { lock.withLock { values[key] = data } }
}

/// Reads and writes what riders saved. Widgets use this; the app uses `SavedPlaces`, which screens can watch.
///
/// The first read also finds what older versions of the app saved. Their lists are left where they are, so going
/// back to one loses nothing.
public struct SavedStore: Sendable {
    private let store: any KeyValueStore
    private let old: any KeyValueStore

    /// `old`: where older versions kept recent stations, apart from the widgets
    public init(_ store: any KeyValueStore = DefaultsStore.appGroup, old: any KeyValueStore = DefaultsStore.appOnly) {
        self.store = store
        self.old = old
    }

    /// Newest first, unless the rider has moved them
    public var stations: [SavedStation] {
        get { read("chicagorail.saved-stations") ?? favorites(store.data(forKey: "chicagorail_favorites")) }
        nonmutating set { write(newValue, "chicagorail.saved-stations") }
    }

    public var trips: [SavedTrip] {
        get { read("chicagorail.saved-trips") ?? [] }
        nonmutating set { write(newValue, "chicagorail.saved-trips") }
    }

    /// Stations looked at lately, latest first
    public var recents: [SavedStation] {
        get { read("chicagorail.recent-stations") ?? favorites(old.data(forKey: "chicagorail_recent_stops")) }
        nonmutating set { write(newValue, "chicagorail.recent-stations") }
    }

    /// Nil when nothing has been written yet, which isn't the same as an empty list. One entry that can't be read
    /// doesn't cost the rest.
    private func read<Item: Decodable>(_ key: String) -> [Item]? {
        store.data(forKey: key).map { Self.items($0) }
    }

    private func write(_ items: some Encodable, _ key: String) {
        if let data = try? JSONEncoder().encode(items) { store.set(data, forKey: key) }
    }

    /// What older versions saved: `[{"stop_id": "CUS", "stop_name": "Chicago Union Station", …}]`.
    /// Those are the ids in Metra's schedule, which is what the API uses.
    private func favorites(_ data: Data?) -> [SavedStation] {
        struct Favorite: Decodable {
            let stop_id, stop_name: String
        }
        let favorites: [Favorite] = data.map(Self.items) ?? []
        return favorites.map {
            SavedStation(id: $0.stop_id, name: $0.stop_name.trimmingCharacters(in: .whitespacesAndNewlines))
        }
    }

    private static func items<Item: Decodable>(_ data: Data) -> [Item] {
        (try? JSONDecoder().decode([Lossy<Item>].self, from: data))?.compactMap(\.item) ?? []
    }
}

private struct Lossy<Item: Decodable>: Decodable {
    let item: Item?

    init(from decoder: any Decoder) throws { item = try? Item(from: decoder) }
}
