import AVFoundation
@main struct PlaybackSmoke {
    @MainActor static func main() async throws {
        for name in Array(CommandLine.arguments.dropFirst())+["resume","redirect"] {
            let path=name=="resume" ? "h264.mp4":name
            let player=AVPlayer(url:URL(string:"http://127.0.0.1:8080/"+path)!)
            player.isMuted=true
            let start:Double=name=="resume" ? 0.6:0
            if !name.hasSuffix("m3u8"){player.seek(to:CMTime(seconds:start,preferredTimescale:600),completionHandler:{_ in})}
            player.play()
            var advanced=false
            for _ in 0..<50 {
                try await Task.sleep(nanoseconds:100_000_000)
                if player.currentItem?.status == .failed {break}
                if player.timeControlStatus == .playing && player.currentTime().seconds > start+0.35 {advanced=true;break}
            }
            print("PROBE",name,advanced ? "advanced":"unconfirmed")
            player.pause()
            player.replaceCurrentItem(with:nil)
        }
    }
}
