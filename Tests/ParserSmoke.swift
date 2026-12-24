import Foundation
@main struct ParserSmoke {
    static func main() throws {
        let text = """
        #EXTM3U
        #EXTINF:-1 tvg-name="News, Today" group-title="Live",News, Today
        https://example.com/stream.m3u8
        #EXTINF:-1 group-title="Filme",Film
        /movie/stream.mp4
        """
        let channels = try Playlist.parse(text,base:URL(string:"https://example.com/list.m3u")!)
        precondition(channels.count == 2 && channels[0].name == "News, Today")
        precondition(channels[1].category == .movies)
        precondition(channels[1].url.absoluteString == "https://example.com/movie/stream.mp4")
        let provider = try Playlist.providerURL(server:"https://example.com:443",username:"a&b",password:"x+y")
        let values = URLComponents(url:provider,resolvingAgainstBaseURL:false)!.queryItems!
        precondition(values.first(where: {$0.name == "username"})?.value == "a&b")
        let hls = try Playlist.parse("#EXTM3U\n#EXT-X-VERSION:3\n#EXTINF:4,\nsegment.ts",base:URL(string:"https://example.com/live.m3u8")!)
        precondition(hls.count == 1 && hls[0].url.path == "/live.m3u8")
        let mixed = """
        #EXTM3U
        #EXTINF:-1 tvg-name="True Crime" group-title="DE Doku Serien 24/7",DE HD
        https://example.com/1
        #EXTINF:-1 tvg-name="True Crime" group-title="UK Cinema",UK FHD
        https://example.com/1
        #EXTINF:-1 tvg-name="True Crime" group-title="UK Cinema",UK FHD
        https://example.com/1
        #EXTINF:-1 group-title="PPV | Live Event",Tyson Fury
        https://example.com/2
        #EXTINF:-1 group-title="24/7",Recorded
        https://example.com/movie/3.mp4
        #EXTINF:-1 group-title="Sport",Show S01E01
        https://example.com/series/4.mkv
        """
        let parsed = try Playlist.parse(mixed,base:nil)
        let again = try Playlist.parse(mixed,base:nil)
        precondition(parsed.map(\.category) == [.live,.live,.live,.movies,.series])
        precondition(parsed[0].meta["tvg-name"]=="True Crime")
        precondition(parsed[0].id == Channel(name:"DE HD",group:"",url:parsed[0].url,logo:nil).id)
        precondition(Set(parsed.map(\.id)).count == 5 && again.map(\.id) == parsed.map(\.id))
        let now = Date(timeIntervalSince1970:0)
        for minutes in [30,60,90,120] {
            let end=now.addingTimeInterval(Double(minutes*60))
            precondition(SleepCountdown.label(until:end,now:now) == "\(minutes):00")
            precondition(SleepCountdown.label(until:end,now:now.addingTimeInterval(1)) == "\(minutes-1):59")
        }
        let deadline = now.addingTimeInterval(90*60)
        precondition(SleepCountdown.label(until:deadline,now:now) == "90:00")
        precondition(SleepCountdown.remaining(until:deadline,now:deadline.addingTimeInterval(1)) == 0)
        precondition(SleepCountdown.label(until:deadline,now:deadline.addingTimeInterval(-15)) == "00:15")
        print("Parser and sleep timer smoke tests passed")
    }
}
