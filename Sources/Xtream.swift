import Foundation

struct XCFailure: Error {
    let code: String
    init(_ code: String) { self.code = code }
    static func reason(_ error: Error) -> String {
        if let failure = error as? XCFailure { return failure.code }
        switch (error as? URLError)?.code {
        case .timedOut: return "timeout"
        case .cannotFindHost,.dnsLookupFailed: return "dns"
        case .notConnectedToInternet: return "offline"
        case .appTransportSecurityRequiresSecureConnection: return "ats"
        case .secureConnectionFailed,.serverCertificateUntrusted,.serverCertificateHasBadDate: return "tls"
        case .cannotConnectToHost: return "connect"
        default: return "network"
        }
    }
}

private final class ProviderRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,didFinishCollecting metrics:URLSessionTaskMetrics){
        if let m=metrics.transactionMetrics.first,let a=m.requestStartDate,let b=m.responseStartDate {
            UserDefaults.standard.set(Int(b.timeIntervalSince(a)*1000),forKey:"ms.apiFirstByte")
        }
    }
    func urlSession(_ session: URLSession,task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,completionHandler: @escaping (URLRequest?) -> Void) {
        let origin = task.originalRequest?.url
        let sameHost = request.url?.host?.lowercased() == origin?.host?.lowercased()
        let secure = origin?.scheme == "http" || request.url?.scheme == "https"
        completionHandler(sameHost && secure ? request : nil)
    }
}

final class Xtream {
    typealias Row = [String:Any]
    let source: Source
    private let session: URLSession
    private let root: String
    private let login: String
    private let path: String
    private(set) var account = [String:Int]()
    private(set) var warning = ""
    private var liveExt = "m3u8"

    init(_ source: Source) throws {
        self.source = source
        guard let url = Playlist.webURL(source.address),
              source.allowHTTP || url.scheme == "https",url.user == nil,url.password == nil,
              var c = URLComponents(url:url,resolvingAgainstBaseURL:false),
              !source.username.isEmpty,!source.password.isEmpty else { throw XCFailure("address") }
        c.query = nil; c.fragment = nil
        var base = c.string ?? ""
        while base.hasSuffix("/") { base.removeLast() }
        for suffix in ["/player_api.php","/get.php"] where base.hasSuffix(suffix) { base.removeLast(suffix.count) }
        root = base
        let safe = CharacterSet(charactersIn:"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
        let user = source.username.addingPercentEncoding(withAllowedCharacters:safe) ?? ""
        let pass = source.password.addingPercentEncoding(withAllowedCharacters:safe) ?? ""
        login = "?username="+user+"&password="+pass
        path = "/"+user+"/"+pass+"/"
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpShouldSetCookies = false
        config.timeoutIntervalForRequest = 45
        config.timeoutIntervalForResource = 600
        session = URLSession(configuration:config,delegate:ProviderRedirects(),delegateQueue:nil)
    }
    deinit { session.invalidateAndCancel() }

    private func request(_ action:String = "") async throws -> Data {
        let began=Date()
        defer {UserDefaults.standard.set(Int(Date().timeIntervalSince(began)*1000),forKey:"ms.api")}
        try Task.checkCancellation()
        let query = action.isEmpty ? "" : "&action="+action
        guard let url = URL(string:root+"/player_api.php"+login+query) else { throw XCFailure("address") }
        let (file,response) = try await session.download(from:url)
        defer { try? FileManager.default.removeItem(at:file) }
        guard let http = response as? HTTPURLResponse else { throw XCFailure("network") }
        guard (200...299).contains(http.statusCode) else { throw XCFailure("http\(http.statusCode)") }
        let data = try Data(contentsOf:file,options:.alwaysMapped)
        guard !data.isEmpty else { throw XCFailure("empty") }
        return data
    }
    static func text(_ value:Any?) -> String {
        if let number = value as? NSNumber { return number.stringValue }
        return (value as? String)?.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
    }
    static func valid(_ value:String) -> Bool {
        !value.isEmpty && value.utf8.allSatisfy { (48...57).contains($0) }
    }
    func authenticate() async throws {
        let data = try await request()
        guard let json = try? JSONSerialization.jsonObject(with:data) as? Row,
              let info = json["user_info"] as? Row else { throw XCFailure("format") }
        let status = Self.text(info["status"]).lowercased()
        if ["expired","disabled","banned"].contains(status) { throw XCFailure(status) }
        guard ["1","true"].contains(Self.text(info["auth"]).lowercased()),
              status.isEmpty || status == "active" else { throw XCFailure("auth") }
        for key in ["exp_date","max_connections","active_cons"] {
            account[key] = Int(Self.text(info[key])) ?? 0
        }
        if let formats = info["allowed_output_formats"] as? [String],!formats.contains("m3u8"),formats.contains("ts") { liveExt = "ts" }
    }
    // Walk the mapped top-level array one object at a time. Nested arrays and
    // quoted braces must not create spurious record boundaries.
    static func rows(_ data:Data,_ consume:(Row)->Void) throws {
        try data.withUnsafeBytes { (bytes:UnsafeRawBufferPointer) in
            var start=0,depth=0,quoted=false,escaped=false,opened=false,closed=false,separator=false
            for i in 0..<bytes.count {
                if i % 65536 == 0 { try Task.checkCancellation() }
                let ch=bytes[i]
                if quoted {
                    if escaped { escaped=false }
                    else if ch==92 { escaped=true }
                    else if ch==34 { quoted=false }
                    continue
                }
                if depth==0 {
                    if ch==32 || ch==10 || ch==13 || ch==9 || (i<3 && data.starts(with:[239,187,191])) { continue }
                    if !opened && ch==91 { opened=true; continue }
                    guard opened && !closed else { throw XCFailure("format") }
                    if ch==93 && (separator || start==0) { closed=true; continue }
                    if separator && ch==44 { separator=false; continue }
                    guard !separator && ch==123 else { throw XCFailure("format") }
                    start=i
                }
                if ch==34 { quoted=true }
                if ch==123 { depth+=1 }
                if ch==125 {
                    depth-=1
                    if depth==0 {
                        try autoreleasepool {
                            guard let row=try? JSONSerialization.jsonObject(with:data.subdata(in:start..<(i+1))) as? Row
                            else { throw XCFailure("format") }
                            consume(row)
                        }
                        separator=true
                    }
                }
            }
            guard closed else { throw XCFailure("format") }
        }
    }
    private func artwork(_ raw:Any?) -> URL? {
        let value=Self.text(raw)
        guard !["","0","null","false","n/a","none","undefined","-"].contains(value.lowercased()),let url=Playlist.webURL(value,base:URL(string:root+"/")),
              source.allowHTTP || url.scheme=="https",url.user==nil,url.password==nil,
              !url.absoluteString.contains(path),!url.absoluteString.lowercased().contains("password=")
        else { return nil }
        return url
    }
    private func channel(_ row:Row,kind:String,groups:[String:String],parent:Channel?=nil,season:String="1") -> Channel? {
        let series = kind=="series" && parent==nil
        let keys = parent != nil ? ["id","episode_id","stream_id"] : series ? ["series_id"] : ["stream_id","id"]
        let id = keys.map{Self.text(row[$0])}.first(where:Self.valid) ?? ""
        guard Self.valid(id) else { return nil }
        let type = series ? "show" : kind=="movies" ? "movie" : kind
        let info=row["info"] as? Row
        let formats=[row["container_extension"],row["extension"],info?["container_extension"]]
        var ext=formats.map { Self.text($0).trimmingCharacters(in:CharacterSet(charactersIn:".")) }
            .first { $0.range(of:"^[A-Za-z0-9]{1,10}$",options:.regularExpression) != nil } ?? ""
        if type=="live" { ext=liveExt }
        guard let url=URL(string:series ? root+"/series-info/"+id : root+"/"+type+path+id+(ext.isEmpty ? "" : "."+ext)) else { return nil }
        let cat=Self.text(row["category_id"])
        let group=parent?.group ?? groups[cat] ?? (cat.isEmpty ? "Other" : "#"+cat)
        var meta=["xcID":"xc-"+type+"-"+id,"kind":kind]
        var name=Self.text(row["name"])
        let keysForImage=series ? ["cover","stream_icon","movie_image"] : ["stream_icon","cover","movie_image","cover_big","poster"]
        var logo=keysForImage.compactMap{artwork(row[$0])}.first ?? artwork(info?["movie_image"])
        let tmdb=Self.text(row["tmdb_id"])
        if Self.valid(tmdb) {meta["tmdb"]=tmdb}
        if series { meta["seriesID"]=id }
        if let parent {
            let number=Self.text(row["episode_num"])
            let s=Self.text(row["season"])
            name=parent.name+" S"+(s.isEmpty ? season : s)+"E"+(number.isEmpty ? id : number)+" "+Self.text(row["title"])
            logo=artwork(info?["movie_image"]) ?? logo ?? parent.logo
            meta["parentID"]=parent.id
            let seasonNumber=s.isEmpty ? season : s
            if Self.valid(seasonNumber),Self.valid(number),let sn=Int(seasonNumber),let ep=Int(number) {
                meta["episodeSlot"]="S"+String(sn)+"E"+String(ep)
            }
        }
        for (src,dest) in [("added","added"),("last_modified","modified"),("epg_channel_id","tvg-id"),("year","year"),("releaseDate","release"),("cast","cast"),("director","director"),("plot","plot")] {
            let value=Self.text(row[src])
            if !value.isEmpty { meta[dest]=String(value.prefix(1500)) }
        }
        var result=Channel(name:name.isEmpty ? "#"+id : name,group:group,url:url,logo:logo,meta:meta)
        if !series,type != "live",let direct=URL(string:Self.text(row["direct_source"])),
           direct.host != nil,direct.user == nil,direct.password == nil,
           direct.scheme=="https" || (source.allowHTTP && direct.scheme=="http") {
            result.alternate=direct
        }
        return result
    }
    func catalogue(progress:@escaping (String) async -> Void) async throws -> [Channel] {
        try await authenticate()
        var output=[Channel](), seen=Set<String>()
        for (kind,categories,streams) in [("live","get_live_categories","get_live_streams"),("movies","get_vod_categories","get_vod_streams"),("series","get_series_categories","get_series")] {
            var groups=[String:String]()
            await progress(categories)
            do {
                let data=try await request(categories)
                try Self.rows(data) { row in
                    groups[Self.text(row["category_id"])]=Self.text(row["category_name"])
                }
            } catch { warning=categories+":"+XCFailure.reason(error) }
            await progress(streams)
            do {
                let before=output.count
                func accept(_ row:Row) {
                    if let x=channel(row,kind:kind,groups:groups),seen.insert(x.id).inserted { output.append(x) }
                }
                try Self.rows(try await request(streams),accept)
                // Some panels return [] without an explicit category_id.
                if before==output.count {
                    for id in groups.keys.filter(Self.valid).sorted() {
                        let began=Date()
        defer {UserDefaults.standard.set(Int(Date().timeIntervalSince(began)*1000),forKey:"ms.api")}
        try Task.checkCancellation()
                        let data=try await request(streams+"&category_id="+id)
                        try Self.rows(data,accept)
                    }
                }
            } catch { warning=streams+":"+XCFailure.reason(error) }
            let began=Date()
        defer {UserDefaults.standard.set(Int(Date().timeIntervalSince(began)*1000),forKey:"ms.api")}
        try Task.checkCancellation()
        }
        guard !output.isEmpty else { throw XCFailure(warning.isEmpty ? "empty" : warning) }
        return output
    }
    // Fetch extra provider information only after a failed VOD request.
    func posterDetails(_ item:Channel) async throws ->([URL],String) {
        let id=String(item.id.dropFirst("xc-movie-".count))
        guard Self.valid(id) else {throw XCFailure("format")}
        let data=try await request("get_vod_info&vod_id="+id)
        guard let json=try JSONSerialization.jsonObject(with:data) as? Row else {throw XCFailure("format")}
        let movie=json["movie_data"] as? Row ?? [:]
        let info=json["info"] as? Row ?? [:]
        let returned=Self.text(movie["stream_id"])
        guard returned.isEmpty || returned==id else {throw XCFailure("format")}
        var urls=[URL]()
        for row in [movie,info] {
            for field in ["stream_icon","cover","movie_image","cover_big","poster"] {
                if let url=artwork(row[field]),!urls.contains(url){urls.append(url)}
            }
        }
        return (urls,Self.text(info["tmdb_id"] ?? info["tmdb"]))
    }
    func recovery(_ item:Channel) async throws ->URL? {
        if item.id.hasPrefix("xc-movie-") {
            let id=String(item.id.dropFirst("xc-movie-".count))
            guard Self.valid(id) else {return nil}
            let data=try await request("get_vod_info&vod_id="+id)
            guard let json=try JSONSerialization.jsonObject(with:data) as? Row,
                  var row=json["movie_data"] as? Row else {return nil}
            let returned=Self.text(row["stream_id"])
            guard returned.isEmpty || returned==id else {return nil}
            row["stream_id"]=id
            let updated=channel(row,kind:"movies",groups:[:])
            return updated?.alternate ?? (updated?.url.pathExtension.isEmpty == false ? updated?.url:nil)
        }
        return nil
    }
    // Only use fresh links from the same series. Older cached entries have
    // the generated S…E… prefix but no explicit slot.
    static func episodeAddress(_ old:Channel,parent:Channel,rows:[Channel],cached:URL?=nil) -> URL? {
        guard old.meta["parentID"]==parent.id else { return nil }
        let candidates=rows.filter { $0.meta["parentID"]==parent.id }
        let prefix=parent.name+" "
        var slot=old.meta["episodeSlot"]
        if slot==nil,old.name.hasPrefix(prefix) {
            let label=String(old.name.dropFirst(prefix.count).prefix { $0 != " " })
            if label.range(of:"^S[0-9]+E[0-9]+$",options:.regularExpression) != nil {
                slot=label
            }
        }
        let exact=candidates.filter { $0.id==old.id }
        let matches:[Channel]
        if exact.count==1,let row=exact.first,
           slot==nil || row.meta["episodeSlot"]==nil || row.meta["episodeSlot"]==slot {
            matches=exact
        } else if let slot {
            matches=candidates.filter { $0.meta["episodeSlot"]==slot }
        } else { return nil }
        guard matches.count==1,let fresh=matches.first else { return nil }
        if let direct=fresh.alternate,direct != old.url {
            // Never route a retry to another known episode.
            if candidates.contains(where: { $0.id != fresh.id && ($0.url==direct || $0.url.deletingPathExtension()==direct.deletingPathExtension()) }) { return nil }
            return direct
        }
        if fresh.url != old.url { return fresh.url }
        return fresh.id==old.id && cached != old.url ? cached:nil
    }
    // Only on a failed episode, never during the catalogue import. Some hosts
    // distinguish their record ID from the stream ID in the very same row.
    private func episodeRetry(_ row:Row, item:Channel, failed:Channel) -> URL? {
        guard item.url==failed.url, item.id==failed.id else { return nil }
        let info=row["info"] as? Row
        let record=String(item.id.dropFirst("xc-series-".count))
        // Use only IDs supplied on the matched episode, never generate neighbours.
        let identifiers=[row["stream_id"],row["episode_id"],info?["stream_id"]].map(Self.text)
        let identifier=identifiers.first { Self.valid($0) && $0 != "0" && $0 != record } ?? record
        guard Self.valid(identifier) else { return nil }
        var ext=item.url.pathExtension
        if ext.isEmpty || identifier==record {
            let fields=[row["container_extension"],row["extension"],info?["container_extension"],info?["extension"]]
            for field in fields {
                let raw=Self.text(field).lowercased()
                let type=String(raw.prefix { $0 != ";" }).trimmingCharacters(in:.whitespaces)
                let normalized=["video/mp4":"mp4","video/x-matroska":"mkv","video/mp2t":"ts",
                                "application/vnd.apple.mpegurl":"m3u8","video/webm":"webm"][type] ?? type
                if normalized != ext.lowercased(),["mp4","mkv","ts","m3u8","webm","avi","m4v","mov"].contains(normalized) {
                    ext=normalized
                    break
                }
            }
        }
        let suffix=ext.isEmpty ? "" : "."+ext
        let retry=URL(string:root+"/series"+path+identifier+suffix)
        return retry==failed.url ? nil:retry
    }
    func episodes(_ parent:Channel,recovering failed:Channel?=nil) async throws -> [Channel] {
        guard let id=parent.meta["seriesID"],Self.valid(id) else { throw XCFailure("format") }
        let data=try await request("get_series_info&series_id="+id)
        guard let json=try? JSONSerialization.jsonObject(with:data) as? Row else { throw XCFailure("format") }
        var groups=json["episodes"] as? Row ?? [:]
        if let list=json["episodes"] as? [Any] {
            for (i,v) in list.enumerated() { groups[String(i+1)]=v }
        }
        var result=[Channel]()
        for (season,values) in groups {
            for row in values as? [Row] ?? [] {
                guard var item=channel(row,kind:"series",groups:[:],parent:parent,season:season) else { continue }
                if let failed, item.alternate==nil || item.alternate==failed.url {
                    item.alternate=episodeRetry(row,item:item,failed:failed)
                }
                result.append(item)
            }
        }
        guard !result.isEmpty else { throw XCFailure("empty") }
        return result
    }
}

// Read-only programme guide. No stream URL or catalogue mutation.
struct LiveProgramme: Identifiable {
    let title:String
    let start:Date
    let end:Date
    var id:Date { start }
    init?(_ row:Xtream.Row,xml:Bool=false) {
        let scale=xml ? 1000.0:1.0
        guard let a=Double(Xtream.text(row[xml ? "start":"start_timestamp"])),
              let b=Double(Xtream.text(row[xml ? "end":"stop_timestamp"])),
              a.isFinite,b.isFinite,b>a else{return nil}
        let raw=Xtream.text(row["title"])
        guard !raw.isEmpty else{return nil}
        title=(!xml ? Data(base64Encoded:raw).flatMap{String(data:$0,encoding:.utf8)} : nil) ?? raw
        start=Date(timeIntervalSince1970:a/scale)
        end=Date(timeIntervalSince1970:b/scale)
    }
}
extension Xtream {
    func liveGuide(_ station:Channel) async throws -> [LiveProgramme] {
        let prefix="xc-live-"
        guard station.category == .live,station.id.hasPrefix(prefix) else{return []}
        let id=String(station.id.dropFirst(prefix.count))
        guard Self.valid(id) else{return []}
        let data=try await request("get_short_epg&stream_id="+id+"&limit=100")
        let json=try JSONSerialization.jsonObject(with:data) as? Row
        return (json?["epg_listings"] as? [Row] ?? []).compactMap{LiveProgramme($0)}.sorted{$0.start<$1.start}
    }
}
