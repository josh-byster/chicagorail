import Foundation

// Which station someone means by what they typed: the API's and website's rule (`StationNames.ts`), on the phone.

extension Sequence<Station> {
    /// Stations whose name, alias or id matches, best first; none until something is typed
    public func matching(_ query: String) -> [Station] {
        let typed = normalize(query)
        guard !typed.isEmpty else { return [] }
        let asTyped = ranked { $0.score(typed) }
        return asTyped.isEmpty ? ranked { $0.looseScore(typed) } : asTyped
    }

    private func ranked(_ score: (Station) -> Int?) -> [Station] {
        compactMap { station in score(station).map { (station: station, score: $0) } }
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

    /// For what nothing matches as typed: every word of it starts a word of the name, in any order, with abbreviations
    /// written out and extra words ignored
    fileprivate func looseScore(_ typed: String) -> Int? {
        let words = typed.split(separator: " ").map(String.init).filter { !extraWords.contains($0) }
        guard !words.isEmpty else { return nil }
        return ([name] + aliases).compactMap { name -> Int? in
            let named = normalize(name).split(separator: " ").map { writtenOut(String($0)) }
            if named == words.map(writtenOut) { return 0 }
            return words.allSatisfy { word in named.contains { $0.hasPrefix(word) || $0 == writtenOut(word) } } ? 4 : nil
        }.min()
    }
}

/// What railroads shorten on signs and riders write out: "Mt. Prospect", "Franklin Pk", "95th St."
private func writtenOut(_ word: String) -> String {
    switch word {
    case "st": "street"
    case "ave": "avenue"
    case "rd": "road"
    case "mt": "mount"
    case "pk": "park"
    case "hts": "heights"
    default: word
    }
}

/// Words people add that aren't in a station's name
private let extraWords: Set = ["station", "metra", "il", "illinois"]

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
