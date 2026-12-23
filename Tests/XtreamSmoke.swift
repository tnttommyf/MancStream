import Foundation
@main struct XtreamSmoke {
    static func main() async throws {
        var source=Source(name:"Fixture",kind:.provider,address:"http://127.0.0.1:8080/test",username:"a+b &",password:"p?/+#",allowHTTP:true)
        let client=try Xtream(source)
        let items=try await client.catalogue { _ in }
        precondition(items.count==12002 && client.warning.isEmpty)
        precondition(client.account["max_connections"]==3)
        precondition(items[0].group=="get_live_categories" && items[0].category == .live)
        precondition(items[0].logo?.path=="/logos/news.png" && items[0].url.port==8080)
        precondition(items[1].group=="get_vod_categories" && items[1].url.pathExtension=="mkv")
        let guide=try await client.liveGuide(items[0])
        precondition(guide.map{$0.title} == ["Now","Next"])
        precondition(guide[0].end == guide[1].start)
        let xml=LiveProgramme(["title":"Now","start":1900000000000,"end":1900000060000],xml:true)
        precondition(xml?.start == guide[0].start)
        let emptyGuide=try await client.liveGuide(items[1])
        precondition(emptyGuide.isEmpty)
        let details=try await client.posterDetails(items[1])
        precondition(details.0.first?.path=="/poster.jpg" && details.1=="42")
        let recovered=try await client.recovery(items[1])
        precondition(recovered?.lastPathComponent=="1.mp4")
        precondition(recovered?.absoluteString.contains("/movie/a%2Bb%20%26/p%3F%2F%2B%23/")==true)
        let series=items.last!
        precondition(series.group=="get_series_categories" && series.logo != nil)
        let episodes=try await client.episodes(series)
        precondition(episodes.first?.name=="Example S2E3 Pilot")
        precondition(episodes.first?.url.lastPathComponent=="91.mp4")
        precondition(items[1].url.lastPathComponent=="1.mkv")
        precondition(episodes.first?.url.absoluteString.contains("/series/")==true)
        let current=episodes[0]
        var old=Channel(name:current.name,group:current.group,url:URL(string:"https://example.invalid/old.mp4")!,logo:nil,meta:current.meta)
        old.meta["episodeSlot"]=nil
        old.meta["xcID"]="xc-series-77"
        precondition(Xtream.episodeAddress(old,parent:series,rows:episodes)==current.url)
        precondition(Xtream.episodeAddress(old,parent:series,rows:[current,current])==nil)
        precondition(Xtream.episodeAddress(old,parent:items[0],rows:episodes)==nil)
        precondition(Xtream.episodeAddress(current,parent:series,rows:episodes)==nil)
        var wrong=current
        wrong.meta["episodeSlot"]="S2E4"
        precondition(Xtream.episodeAddress(old,parent:series,rows:[wrong])==nil)
        var renewed=current
        renewed.alternate=URL(string:"https://example.invalid/fresh.mp4")
        precondition(Xtream.episodeAddress(current,parent:series,rows:[renewed])==renewed.alternate)
        for (show,slot,file,mime) in [("52","S1E3","701.mp4","video/mp4"),
                                     ("52","S2E1","702.mkv","video/x-matroska"),
                                     ("53","S4E8","703.ts","video/mp2t"),
                                     ("54","S1E3","701.mp4","video/mp4"),
                                     ("54","S3E2","702.mkv","video/x-matroska")] {
            var parent=series
            parent.meta["seriesID"]=show
            parent.meta["xcID"]="xc-show-"+show
            let rows=try await client.episodes(parent)
            let episode=rows.first { $0.meta["episodeSlot"]==slot }!
            let (_,failure)=try await URLSession.shared.data(from:episode.url)
            precondition((failure as? HTTPURLResponse)?.statusCode==404)
            let retry=try await client.episodes(parent,recovering:episode)
            let url=Xtream.episodeAddress(episode,parent:parent,rows:retry)!
            precondition(url.lastPathComponent==file)
            precondition(url.absoluteString.contains("/test/series/a%2Bb%20%26/p%3F%2F%2B%23/"))
            var request=URLRequest(url:url)
            request.setValue("bytes=0-31",forHTTPHeaderField:"Range")
            let (bytes,response)=try await URLSession.shared.data(for:request)
            let http=response as! HTTPURLResponse
            precondition(http.statusCode==206 && http.mimeType==mime && bytes.count==32)
            precondition(http.value(forHTTPHeaderField:"Content-Range")?.hasPrefix("bytes 0-31/")==true)
        }
        // Film Club control: first URL works, no alternative should be guessed.
        var control=series
        control.meta["seriesID"]="55"
        control.meta["xcID"]="xc-show-55"
        let normal=try await client.episodes(control)
        let (_,ok)=try await URLSession.shared.data(from:normal[0].url)
        precondition((ok as? HTTPURLResponse)?.statusCode==200)
        precondition(Xtream.episodeAddress(normal[0],parent:control,rows:normal)==nil)
        print("Synthetic controls: The Good Doctor S1E3 recovery and Film Club first URL")
        source.password="invalid"
        do { try await Xtream(source).authenticate();fatalError("Expected login rejection") }
        catch let e as XCFailure { precondition(e.code=="auth") }
        print("Xtream loopback checks passed")
    }
}
