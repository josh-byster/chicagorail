import Foundation

// Which station someone means by what they typed: the API's and website's rule (`StationNames.ts`), on the phone.

extension Sequence<Station> {
    /// Stations whose name, alias or id matches, best first; none until something is typed
    public func matching(_ query: String) -> [Station] {
        let typed = normalize(query)
        guard !typed.isEmpty else { return [] }
        return compactMap { station in station.score(typed).map { (station: station, score: $0) } }
            .sorted { ($0.score, $0.station.name) < ($1.score, $1.station.name) }
            .map(\.station)
    }
}

extension Station {
    /// The other name that matched when its own doesn't, to say why it's listed: "Ogilvie" for Chicago OTC
    public func matchedAlias(_ query: String) -> String? {
        let typed = normalize(query)
        guard !typed.isEmpty, nameScore(name, typed) == nil else { return nil }
        return aliases.first { nameScore($0, typed) != nil }
    }

    fileprivate func score(_ typed: String) -> Int? {
        normalize(id) == typed ? 0 : ([name] + aliases).compactMap { nameScore($0, typed) }.min()
    }
}

/// 0 is exact; larger is worse; nil is no match
private func nameScore(_ name: String, _ typed: String) -> Int? {
    let name = normalize(name)
    if name == typed { return 0 }
    if name.hasPrefix(typed) { return 1 }
    if name.split(separator: " ").contains(where: { $0.hasPrefix(typed) }) { return 2 }
    return name.contains(typed) ? 3 : nil
}

/// Lowercase, without accents or punctuation, one space between words
private func normalize(_ text: String) -> String {
    let accents: ClosedRange<UInt32> = 0x300...0x36F
    let bare = String(String.UnicodeScalarView(
        text.decomposedStringWithCompatibilityMapping.unicodeScalars.filter { !accents.contains($0.value) }
    ))
    return bare.lowercased()
        .split { !($0.isASCII && ($0.isLetter || $0.isNumber)) }
        .joined(separator: " ")
}
