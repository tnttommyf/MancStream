import Foundation
import AVKit
import Combine
import KSPlayer
import OSLog

struct StreamHealth {
    private var waiting:TimeInterval?
    private var healthy:TimeInterval?
    private var last:Double?
    private var previous:TimeInterval?
    mutating func update(now:TimeInterval,position:Double,playing:Bool,waitingForData:Bool)->(stalled:Bool,stable:Bool){
        // A suspended process cannot observe the interval it missed.
        if let previous,now-previous>3 {waiting=nil;healthy=nil}
        previous=now
        defer {if position.isFinite {last=position}}
        if playing,position.isFinite,let last,position>last {
            waiting=nil
            if healthy==nil {healthy=now}
            return (false,now-(healthy ?? now)>=60)
        }
        if waitingForData {
            healthy=nil
            if waiting==nil {waiting=now}
        }else if !playing {healthy=nil;waiting=nil}
        return (waitingForData && now-(waiting ?? now)>=30,false)
    }
    static let delays:[UInt64]=[1,2,4,8,12]
}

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
    private let live:Bool
    static let log=Logger(subsystem:"com.mancstream.iptv",category:"Playback")
    var transitioningUntil:TimeInterval=0
    var audioInterrupted=false
    var resumeAfterInterruption=false
    var transition:Bool {audioInterrupted || ProcessInfo.processInfo.systemUptime<transitioningUntil}
    func protectTransition(){
        transitioningUntil=ProcessInfo.processInfo.systemUptime+4
    }
    func livePictureTransition(_ changing: Bool) {
        guard live else { return }
        // Cover both sides of AVKit's asynchronous handoff, even if it
        // takes longer than the original four-second grace period.
        protectTransition()
        if changing { transitioningUntil += 6 }
    }
    func interruption(_ note:Notification){
        guard let raw=note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else{return}
        if raw==AVAudioSession.InterruptionType.began.rawValue {
            audioInterrupted=true
            resumeAfterInterruption=(live && (resumeAfterInterruption || player.timeControlStatus == .waitingToPlayAtSpecifiedRate)) || running || player.rate>0 || since != nil || decoder?.isPlaying==true
        }else{
            audioInterrupted=false;protectTransition()
            let flags=note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
            checkDeadline()
            if !expired,resumeAfterInterruption,AVAudioSession.InterruptionOptions(rawValue:flags).contains(.shouldResume){
                activate()
                if let decoder {decoder.play()}else if player.currentItem != nil {player.play()}
            }
            resumeAfterInterruption=false
        }
    }
    private var url: URL
    weak var liveDisplay: AVPlayerViewController?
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
        stopMedia(deactivate:false)
        activate()
        KSOptions.logger=SilentDecoderLog()
        // Poll at display cadence so a late frame can catch up on the next
        // refresh. KSPlayer still schedules presentation against audio PTS.
        KSOptions.preferredFrame = false
        let options=KSOptions()
        // Let FFmpeg negotiate VideoToolbox for live video as well as software formats.
        options.hardwareDecode = true
        options.userAgent="MancStream/2.2.2"
        options.preferredForwardBufferDuration=1.5
        options.maxBufferDuration=16
        options.startPlayTime=max(0,from)
        options.formatContextOptions["protocol_whitelist"]="http,https,tcp,tls,crypto"
        options.formatContextOptions["rw_timeout"]=10000000
        options.formatContextOptions["reconnect"]=0
        let engine=KSMEPlayer(url:url,options:options)
        // KSPlayer configures the shared session during initialization.
        if sharingAudio {activate()}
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

    init(url: URL,live:Bool=false,directTransport:Bool=false) {
        self.live=live
        self.url = url
        self.player = live && directTransport ? AVPlayer() : AVPlayer(url:url)
        // Keep live audio eligible for background playback even without PiP.
        player.audiovisualBackgroundPlaybackPolicy = .continuesIfPossible
        player.automaticallyWaitsToMinimizeStalling=true
        player.currentItem?.preferredForwardBufferDuration=live ? 0:2
    }
    // Give other apps access to audio during the handoff without issuing play/pause.
    private var sharingAudio=false
    func shareVideoAudio(_ enabled:Bool) {
        guard sharingAudio != enabled, !expired, decoder != nil || player.currentItem != nil else {return}
        let audio=AVAudioSession.sharedInstance()
        guard audio.category == .playback else {return}
        do {
            try audio.setCategory(.playback,mode:.moviePlayback,
                                  options:enabled ? [.mixWithOthers] : [])
            sharingAudio=enabled
        } catch {Self.log.error("Video audio handoff unavailable")}
    }
    private func activate() {
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback,mode:.moviePlayback,options:sharingAudio ? [.mixWithOthers] : [])
            try AVAudioSession.sharedInstance().setActive(true)
            audioWarning = false
        } catch { audioWarning = true }
    }
    func play() {
        activate()
        if player.currentItem == nil {
            player.replaceCurrentItem(with:AVPlayerItem(url:url))
        }
        SleepClock.shared.active=self
        expired = false
        player.play()
    }
    func playTransport(_ next:URL) {
        guard live else {return}
        url=next
        SleepClock.shared.active=self
        expired=false
        decode(from:0)
    }
    func tune(_ next:URL) {
        url=next
        retry()
    }
    func retry(from position:Double=0) {
        if decoder != nil {stopMedia(deactivate:false)}
        player.currentItem?.cancelPendingSeeks()
        let item=AVPlayerItem(url:url)
        item.preferredForwardBufferDuration=live ? 0:2
        player.replaceCurrentItem(with:item)
        if !live && position.isFinite && position>0 { player.seek(to:CMTime(seconds:position,preferredTimescale:600)) }
        if audioWarning {activate()}
        player.play()
    }
    func stopFailedPPV(_ engine:KSMEPlayer) {
        guard live,decoder === engine else {return}
        engine.delegate=nil
        decoder=nil
        engine.shutdown()
    }
    func checkDeadline(){SleepClock.shared.check()}
    func expire(){expired=true;stopMedia()}
    func close() {
        observation?.invalidate()
        flush(false)
        if SleepClock.shared.active === self {SleepClock.shared.active=nil}
        stopMedia()
    }
    private func stopMedia(deactivate:Bool=true) {
        decoder?.delegate=nil
        decoder?.pipController?.stopPictureInPicture()
        decoder?.shutdown()
        decoder=nil
        player.pause()
        player.currentItem?.cancelPendingSeeks()
        // Disconnect the underlying live stream, rather than only muting it.
        player.replaceCurrentItem(with:nil)
        if deactivate {try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)}
    }
}

