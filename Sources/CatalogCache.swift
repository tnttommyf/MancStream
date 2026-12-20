import Foundation
import CryptoKit

enum CatalogCache {
    struct Snapshot:Codable {
        let items:[Channel]
        let account:[String:Int]
    }
    static func snapshot(_ source:Source)->URL {
        FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0]
            .appendingPathComponent("Library").appendingPathComponent(file(source).lastPathComponent)
    }
    static func persist(_ snapshot:Snapshot,to url:URL) throws {
        var dir=url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        var flags=URLResourceValues()
        flags.isExcludedFromBackup=true
        try dir.setResourceValues(flags)
        let encoder=JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let encoded=try encoder.encode(snapshot)
        if let original=try? Data(contentsOf:url,options:.mappedIfSafe),original==encoded {return}
        try encoded.write(to:url,options:[.atomic,.completeFileProtection])
    }
    static var folder: URL {
        FileManager.default.urls(for:.cachesDirectory,in:.userDomainMask)[0].appendingPathComponent("MancEpisodes")
    }
    static func file(_ source:Source)->URL {
        let data=(try? JSONEncoder.sorted.encode(source)) ?? Data(source.id.uuidString.utf8)
        return folder.appendingPathComponent(SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined())
    }
    static func save(_ items:[Channel],source:Source) {
        let episodes=items.filter { $0.meta["parentID"] != nil }
        guard !episodes.isEmpty else { return }
        let location=file(source)
        try? FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
        if let data=try? JSONEncoder().encode(episodes) {
            try? data.write(to:location,options:[.atomic,.completeFileProtection])
        }
    }
    static func restore(_ source:Source,into items:inout [Channel]) {
        guard let data=try? Data(contentsOf:file(source)),
              let cached=try? JSONDecoder().decode([Channel].self,from:data) else { return }
        let shows=Set(items.filter{$0.meta["seriesID"] != nil}.map(\.id))
        items.append(contentsOf:cached.filter{shows.contains($0.meta["parentID"] ?? "")})
    }
    static func clear() { try? FileManager.default.removeItem(at:folder) }
}
private extension JSONEncoder {
    static var sorted:JSONEncoder {
        let e=JSONEncoder()
        e.outputFormatting = .sortedKeys
        return e
    }
}

enum Artwork {
    static func lookup(_ title:String,series:Bool,de:Bool) async -> [[String:String]] {
        guard !title.isEmpty,title.count<=160,var c=URLComponents(string:"https://itunes.apple.com/search") else { return [] }
        c.queryItems=[URLQueryItem(name:"term",value:title),URLQueryItem(name:"country",value:de ? "DE" : "GB"),
                      URLQueryItem(name:"entity",value:series ? "tvSeason" : "movie"),URLQueryItem(name:"limit",value:"10")]
        guard let url=c.url,let (data,_)=try? await URLSession.shared.data(for:URLRequest(url:url,timeoutInterval:8)),
              let response=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
              let rows=response["results"] as? [[String:Any]] else { return [] }
        return rows.map { row in
            var safe=[String:String]()
            for field in ["artistName","trackName","releaseDate","artworkUrl100"] { safe[field]=row[field] as? String }
            return safe
        }
    }
}
