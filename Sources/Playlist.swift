import Foundation
import CryptoKit

struct Channel: Identifiable, Hashable, Codable {
    let name: String
    let group: String
    let url: URL
    let logo: URL?
    var meta: [String:String] = [:]
    var alternate:URL? = nil
    var id: String { meta["xcID"] ?? SHA256.hash(data: Data(url.absoluteString.utf8)).map { String(format: "%02x", $0) }.joined() }
    var category: Category {
        switch meta["kind"] {
        case "live": return .live
        case "movies": return .movies
        case "series": return .series
        default: break
        }
        let g = group.lowercased()
        let p = url.path.lowercased()
        if p.contains("/series/") || g.contains("serie") || g.contains("series") { return .series }
        if p.contains("/movie/") || ["film","movie","vod","cinema","kino"].contains(where: { g.contains($0) }) { return .movies }
        return .live
    }
}
enum Category: String, CaseIterable, Hashable {
    case live = "Live-TV", movies = "Filme", series = "Serien"
    var icon: String {
        switch self { case .live: return "tv"; case .movies: return "film"; case .series: return "rectangle.stack" }
    }
}
enum StreamError: LocalizedError {
    case invalidURL, invalidPlaylist, unavailable, tooLarge, storage
    var errorDescription: String? {
        switch self {
        case .invalidURL: return "Bitte gib eine gültige HTTP- oder HTTPS-Adresse ein."
        case .invalidPlaylist: return "Keine gültigen Streams gefunden. Prüfe deine M3U-Playlist oder die Zugangsdaten."
        case .unavailable: return "Die Quelle ist nicht erreichbar oder der Anbieter lehnt den Zugriff ab."
        case .tooLarge: return "Die Playlist ist zu groß (maximal 50 MB)."
        case .storage: return "Die Quelle konnte nicht sicher gespeichert werden."
        }
    }
}
struct Playlist {
    static func webURL(_ text: String, base: URL? = nil) -> URL? {
        guard let url = URL(string: text.trimmingCharacters(in: .whitespacesAndNewlines), relativeTo: base)?.absoluteURL,
              let scheme = url.scheme?.lowercased(), ["https","http"].contains(scheme),
              let host = url.host, !host.isEmpty else { return nil }
        return url
    }
    static func parse(_ text: String, base: URL? = nil) throws -> [Channel] {
        let clean = text.replacingOccurrences(of: "\u{FEFF}", with: "")
        guard clean.contains("#EXTM3U") || clean.contains("#EXTINF:") else { throw StreamError.invalidPlaylist }
        // An HLS manifest is one playable stream, not a list of individual video fragments.
        if clean.contains("#EXT-X-"), let base {
            return [Channel(name: "HLS-Stream", group: "Live", url: base, logo: nil)]
        }
        var result: [Channel] = [], name: String?, group = "Weitere Sender", logo: URL?
        var meta = [String:String]()
        var seen = Set<URL>()
        for raw in clean.components(separatedBy: .newlines) {
            let line = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.hasPrefix("#EXTINF:") {
                var inQuote = false
                var comma: String.Index?
                for i in line.indices {
                    if line[i] == "\"" { inQuote.toggle() }
                    if line[i] == "," && !inQuote { comma = i; break }
                }
                let metadata = comma.map { String(line[..<$0]) } ?? line
                name = comma.map { String(line[line.index(after: $0)...]).trimmingCharacters(in: .whitespaces) }
                if name?.isEmpty != false { name = attribute("tvg-name", in: metadata) }
                group = attribute("group-title", in: metadata) ?? "Weitere Sender"
                meta = [:]
                for key in ["collection","cast","director","year","plot","release","tvg-id","catchup-source","trailer","intro","recap"] { meta[key] = attribute(key,in:metadata) }
                logo = attribute("tvg-logo", in: metadata).flatMap { webURL($0, base: base) }
            } else if line.hasPrefix("#EXTGRP:") {
                group = String(line.dropFirst(8)).trimmingCharacters(in: .whitespaces)
            } else if !line.isEmpty && !line.hasPrefix("#"), let url = webURL(line, base: base) {
                if seen.insert(url).inserted {
                    result.append(Channel(name: name ?? "Stream \(result.count + 1)", group: group.isEmpty ? "Weitere Sender" : group, url: url, logo: logo, meta: meta))
                }
                meta = [:]; name = nil; group = "Weitere Sender"; logo = nil
            }
        }
        guard !result.isEmpty else { throw StreamError.invalidPlaylist }
        return result
    }
    static func attribute(_ key: String, in text: String) -> String? {
        guard let start = text.range(of: key + "=\"", options: .caseInsensitive) else { return nil }
        let tail = text[start.upperBound...]
        guard let end = tail.firstIndex(of: "\"") else { return nil }
        let value = String(tail[..<end])
        return value.isEmpty ? nil : value
    }
    static func providerURL(server: String, username: String, password: String) throws -> URL {
        guard let input = webURL(server), var c = URLComponents(url: input, resolvingAgainstBaseURL: false),
              !username.isEmpty, !password.isEmpty, c.user == nil, c.password == nil else { throw StreamError.invalidURL }
        let path = c.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        c.path = "/" + (path.isEmpty ? "" : path + "/") + "get.php"
        c.queryItems = [URLQueryItem(name:"username", value:username), URLQueryItem(name:"password", value:password),
                        URLQueryItem(name:"type", value:"m3u_plus"), URLQueryItem(name:"output", value:"m3u8")]
        c.percentEncodedQuery = c.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        c.fragment = nil
        guard let url = c.url else { throw StreamError.invalidURL }
        return url
    }
}
