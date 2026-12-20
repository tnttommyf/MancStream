import Foundation
import AVKit
import Combine
import KSPlayer

@MainActor final class SleepClock:ObservableObject {
    static let shared=SleepClock()
    @Published var deadline=UserDefaults.standard.object(forKey:"sleepUntil") as? Date
    weak var active:PlaybackSession?
    private var alarm:Task<Void,Never>?
    func set(_ date:Date?) {
        deadline=date
        UserDefaults.standard.set(date,forKey:"sleepUntil")
        NotificationCenter.default.post(name:Notification.Name("SleepChange"),object:date)
        alarm?.cancel()
        guard let date else {return}
        alarm=Task {
            try? await Task.sleep(nanoseconds:UInt64(max(0,min(7200,date.timeIntervalSinceNow))*1e9))
            if !Task.isCancelled { check() }
        }
    }
    func check(){
        if let deadline,deadline<=Date(){ active?.expire();set(nil) }
    }
}

@MainActor final class PlaybackSession: ObservableObject {
    let player: AVPlayer
    private var url: URL
    var decoderFailure:Int?
    @Published var decoder:KSMEPlayer?
    var hasDecodedFrame:Bool {decoder?.videoOutput?.pixelBuffer != nil}
    var position:Double { decoder?.currentPlaybackTime ?? player.currentTime().seconds }
    var duration:Double { decoder?.duration ?? player.currentItem?.duration.seconds ?? 0 }
    var running:Bool {
        if let decoder {return decoder.isPlaying && decoder.loadState == .playable}
        return player.timeControlStatus == .playing
    }
    func seekTo(_ p:Double){
        if let decoder {decoder.seek(time:p){_ in}}
        else {player.seek(to:CMTime(seconds:p,preferredTimescale:600))}
    }
    func decode(from:Double){
        stopMedia()
        KSOptions.logger=SilentDecoderLog()
        let options=KSOptions()
        options.hardwareDecode=true
        options.userAgent="MancStream/2.2.1"
        options.preferredForwardBufferDuration=1.5
        options.maxBufferDuration=16
        options.startPlayTime=max(0,from)
        options.formatContextOptions["protocol_whitelist"]="http,https,tcp,tls,crypto"
        options.formatContextOptions["rw_timeout"]=10000000
        options.formatContextOptions["reconnect"]=0
        let engine=KSMEPlayer(url:url,options:options)
        decoderFailure=nil
        decoder=engine
        engine.delegate=self
        engine.pipController?.canStartPictureInPictureAutomaticallyFromInline=true
        engine.prepareToPlay()
        engine.play()
    }
    private var waitingSince:Date?
    private var observation:NSKeyValueObservation?
    private var since:TimeInterval?
    private var stationID=""
    var measure:(String,Double)->Void={_,_ in}
    func track(_ id:String){
        flush(false)
        stationID=id
        waitingSince=Date()
        if observation==nil {
            observation=player.observe(\.timeControlStatus,options:[.new]) { [weak self] _,change in
                let running=change.newValue == .playing
                let stamp=ProcessInfo.processInfo.systemUptime
                DispatchQueue.main.async { self?.flush(running,stamp) }
            }
        }
    }
    func flush(_ running:Bool,_ stamp:Double=ProcessInfo.processInfo.systemUptime){
        if running,let began=waitingSince {Timings.record("buffer",began);waitingSince=nil}
        if player.timeControlStatus == .waitingToPlayAtSpecifiedRate && waitingSince==nil {waitingSince=Date()}
        if let since,stamp>since { measure(stationID,stamp-since) }
        since=running ? stamp:nil
    }
    @Published private(set) var expired = false
    @Published private(set) var audioWarning = false

    init(url: URL) {
        self.url = url
        self.player = AVPlayer(url:url)
        player.currentItem?.preferredForwardBufferDuration=2
    }
    func play() {
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback,mode:.moviePlayback)
            try AVAudioSession.sharedInstance().setActive(true)
            audioWarning = false
        } catch { audioWarning = true }
        if player.currentItem == nil {
            player.replaceCurrentItem(with:AVPlayerItem(url:url))
        }
        SleepClock.shared.active=self
        expired = false
        player.play()
    }
    func tune(_ next:URL) {
        player.pause()
        player.currentItem?.cancelPendingSeeks()
        player.replaceCurrentItem(with:nil)
        url=next
        retry()
    }
    func retry(from position:Double=0) {
        stopMedia()
        let item=AVPlayerItem(url:url)
        item.preferredForwardBufferDuration=2
        player.replaceCurrentItem(with:item)
        if position.isFinite && position>0 { player.seek(to:CMTime(seconds:position,preferredTimescale:600)) }
        play()
    }
    func checkDeadline(){SleepClock.shared.check()}
    func expire(){expired=true;stopMedia()}
    func close() {
        observation?.invalidate()
        flush(false)
        if SleepClock.shared.active === self {SleepClock.shared.active=nil}
        stopMedia()
    }
    private func stopMedia() {
        decoder?.delegate=nil
        decoder?.pipController?.stopPictureInPicture()
        decoder?.shutdown()
        decoder=nil
        player.pause()
        player.currentItem?.cancelPendingSeeks()
        // Disconnect the underlying live stream, rather than only muting it.
        player.replaceCurrentItem(with:nil)
        try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
    }
}

