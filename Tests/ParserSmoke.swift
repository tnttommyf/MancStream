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
