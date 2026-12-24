import Foundation
import CryptoKit

struct Channel: Identifiable, Hashable, Codable {
    let name: String
    let group: String
    let url: URL
    let logo: URL?
    var meta: [String:String] = [:]
    var alternate:URL? = nil
    var id: String { meta["xcID"] ?? meta["m3uID"] ?? SHA256.hash(data: Data(url.absoluteString.utf8)).map { String(format: "%02x", $0) }.joined() }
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
    // Classify M3U rows once at import. Group names can describe the programme, not the medium.
    private static let episode = try! NSRegularExpression(pattern: #"(?i)\b(?:s\d{1,3}\s*e\d{1,4}|\d{1,3}x\d{1,3})\b"#)
    private static let cinemaStation = try! NSRegularExpression(pattern: #"(?i)^[a-z]{2,3}[^a-z0-9]+(?:cinema|kino|[a-z]+\s+select\s+(?:cinema|kino))\s*$"#)
    private static let broadcast = try! NSRegularExpression(pattern: #"(?i)\b(?:24\s*[/x-]\s*7|ppv|live[ -]*events?|sports?\s*(?:sender|events?)|film\s*sender|boxing\s*pass)\b"#)
    private static func kind(_ url:URL,_ group:String,_ name:String,_ meta:[String:String])->String {
        let path=url.path.lowercased()
        if path.contains("/live/") { return "live" }
        if path.contains("/series/") { return "series" }
        if path.contains("/movie/") { return "movies" }
        for field in ["tvg-type","type"] {
            switch meta[field]?.lowercased() ?? "" {
            case "live","tv","channel","radio","event","ppv": return "live"
            case "series","serie","episode","show": return "series"
            case "movie","movies","film","vod": return "movies"
            default: break
            }
        }
        let g=group.lowercased()
        let label=group+" "+name
        let file=["mp4","mkv","avi","m4v","mov","webm","wmv","mpg"].contains(url.pathExtension.lowercased())
        if !file && cinemaStation.firstMatch(in:group,range:NSRange(group.startIndex...,in:group)) != nil { return "live" }
        if !file && broadcast.firstMatch(in:label,range:NSRange(label.startIndex...,in:label)) != nil { return "live" }
        if episode.firstMatch(in:name,range:NSRange(name.startIndex...,in:name)) != nil { return "series" }
        if !file && (path.hasSuffix(".ts") || meta["tvg-id"]?.isEmpty == false) { return "live" }
        if g.contains("serie") || g.contains("shows") { return "series" }
        if file || ["film","movie","vod","cinema","kino"].contains(where:{g.contains($0)}) { return "movies" }
        return "live"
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
        var variants = Set<[String]>()
        for raw in clean.components(separatedBy: .newlines) {
            let line = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.prefix(8).uppercased()=="#EXTINF:" {
                var inQuote = false
                var comma: String.Index?
                for i in line.indices {
                    if line[i] == "\"" { inQuote.toggle() }
                    if line[i] == "," && !inQuote { comma = i; break }
                }
                let metadata = (comma.map { String(line[..<$0]) } ?? line).replacingOccurrences(of:"\t",with:" ")
                name = comma.map { String(line[line.index(after: $0)...]).trimmingCharacters(in: .whitespaces) }
                if name?.isEmpty != false { name = attribute("tvg-name", in: metadata) }
                group = attribute("group-title", in: metadata) ?? "Weitere Sender"
                meta = [:]
                for key in ["tvg-name","tvg-type","type","tvg-language","tvg-country","tvg-quality","language","country","quality","original-title","collection","cast","director","year","plot","release","tvg-id","catchup-source","trailer","intro","recap"] { meta[key] = attribute(key,in:metadata) }
                logo = attribute("tvg-logo", in: metadata).flatMap { webURL($0, base: base) }
            } else if line.prefix(8).uppercased()=="#EXTGRP:" {
                group = String(line.dropFirst(8)).trimmingCharacters(in: .whitespaces)
            } else if !line.isEmpty && !line.hasPrefix("#"), let url = webURL(line, base: base) {
                let title=name ?? "Stream \(result.count + 1)"
                let category=group.isEmpty ? "Weitere Sender" : group
                meta["kind"]=kind(url,category,title,meta)
                let keys=["kind","tvg-id","tvg-name","tvg-language","tvg-country","tvg-quality","language","country","quality","original-title"]
                let identity: [String] = [url.absoluteString,name ?? "",category] + keys.map { meta[$0] ?? "" }
                if variants.insert(identity).inserted {
                    // The first row retains its legacy URL ID, including on manual refresh.
                    if !seen.insert(url).inserted {
                        let bytes=Data(identity.joined(separator:"\u{0}").utf8)
                        meta["m3uID"]=SHA256.hash(data:bytes).map { String(format:"%02x",$0) }.joined()
                    }
                    result.append(Channel(name:title,group:category,url:url,logo:logo,meta:meta))
                }
                meta = [:]; name = nil; group = "Weitere Sender"; logo = nil
            }
        }
        guard !result.isEmpty else { throw StreamError.invalidPlaylist }
        return result
    }
    static func attribute(_ key: String, in text: String) -> String? {
        guard let start = text.range(of: " " + key + "=\"", options: .caseInsensitive) else { return nil }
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
