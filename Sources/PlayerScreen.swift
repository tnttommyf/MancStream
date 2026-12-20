import SwiftUI
import AVKit
import AVFoundation
import Combine

private let playerAccent = Color(red:0.18,green:0.87,blue:0.83)

/// Real iOS playback controller with Apple's built-in Picture in Picture controls.
struct NativeVideoPlayer: UIViewControllerRepresentable {
    let player: AVPlayer
    var gravity: AVLayerVideoGravity = .resizeAspect
    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let controller = AVPlayerViewController()
        controller.player = player
        controller.showsPlaybackControls = true
        controller.allowsPictureInPicturePlayback = true
        controller.canStartPictureInPictureAutomaticallyFromInline = true
        controller.videoGravity = gravity
        controller.delegate = context.coordinator
        return controller
    }
    func updateUIViewController(_ controller: AVPlayerViewController, context: Context) {
        controller.videoGravity = gravity
        if controller.player !== player { controller.player = player }
    }
    func makeCoordinator() -> Coordinator { Coordinator() }
    final class Coordinator: NSObject, AVPlayerViewControllerDelegate {
        func playerViewController(_ playerViewController: AVPlayerViewController,
                                  restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completionHandler: @escaping (Bool) -> Void) {
            // The original player screen remains presented while the user is in another app.
            completionHandler(playerViewController.viewIfLoaded?.window != nil)
        }
    }
}

@MainActor final class PlaybackSession: ObservableObject {
    let player: AVPlayer
    private let url: URL
    @Published private(set) var deadline: Date?
    @Published private(set) var expired = false
    @Published private(set) var audioWarning = false
    private var sleepTask: Task<Void,Never>?
    init(url: URL) {
        self.url = url
        self.player = AVPlayer(url:url)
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
        expired = false
        player.play()
    }
    func retry() {
        player.replaceCurrentItem(with:AVPlayerItem(url:url))
        play()
    }
    func scheduleSleep(minutes: Int) {
        guard SleepCountdown.options.contains(minutes) else { return }
        cancelSleep()
        let date = Date().addingTimeInterval(TimeInterval(minutes*60))
        deadline = date
        sleepTask = Task { [weak self] in
            do { try await Task.sleep(nanoseconds:UInt64(minutes)*60_000_000_000) }
            catch { return }
            guard !Task.isCancelled else { return }
            self?.checkDeadline()
        }
    }
    func cancelSleep() {
        sleepTask?.cancel()
        sleepTask = nil
        deadline = nil
    }
    func checkDeadline() {
        guard let deadline, SleepCountdown.remaining(until:deadline,now:Date()) == 0 else { return }
        cancelSleep()
        expired = true
        stopMedia()
    }
    func close() {
        cancelSleep()
        stopMedia()
    }
    private func stopMedia() {
        player.pause()
        // Disconnect the underlying live stream, rather than only muting it.
        player.replaceCurrentItem(with:nil)
        try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
    }
}

struct PlayerScreen: View {
    let channel: Channel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var session: PlaybackSession
    @State private var failed = false
    @State private var ready = false
    @State private var started = false
    let resume: Double
    let german: Bool
    let hasNext: Bool
    let swipe: (Int) -> Void
    let sample: (Double,Bool) -> Void
    let report: (Double,Double,Bool) -> Void
    init(channel:Channel,resume:Double = 0,german:Bool = true,hasNext:Bool = false,swipe:@escaping(Int)->Void = {_ in},sample:@escaping(Double,Bool)->Void = {_,_ in},report:@escaping(Double,Double,Bool)->Void = {_,_,_ in}) {
        self.resume = resume
        self.german = german
        self.hasNext = hasNext
        self.swipe = swipe
        self.sample = sample
        self.report = report
        self.channel = channel
        _session = StateObject(wrappedValue:PlaybackSession(url:channel.url))
    }
    @State private var locked = false
    @State private var retries = 0
    @State private var gravity: AVLayerVideoGravity = .resizeAspect
    private func tr(_ en:String,_ de:String)->String { german ? de : en }
    private func seek(_ delta:Double) {
        let p = session.player.currentTime().seconds
        if p.isFinite { session.player.seek(to:CMTime(seconds:max(0,p+delta),preferredTimescale:600)) }
        UIImpactFeedbackGenerator(style:.light).impactOccurred()
    }
    private func savePosition() {
        let p = session.player.currentTime().seconds
        let d = session.player.currentItem?.duration.seconds ?? 0
        if p.isFinite && p > 0 { report(p,d.isFinite ? d : 0,false) }
    }
    private var video: some View {
        NativeVideoPlayer(player:session.player,gravity:gravity)
            .aspectRatio(16/9,contentMode:.fit)
            .allowsHitTesting(!locked)
            .simultaneousGesture(SpatialTapGesture(count:2).onEnded { event in
                if !locked { seek(event.location.x < UIScreen.main.bounds.width/2 ? -10 : 10) }
            })
            .simultaneousGesture(DragGesture(minimumDistance:25).onEnded { event in
                guard !locked else { return }
                let delta = event.translation
                if abs(delta.width) > abs(delta.height) {
                    if abs(delta.width)>90 && channel.category == .live {
                        session.close()
                        dismiss()
                        swipe(delta.width < 0 ? 1 : -1)
                    }
                } else if event.startLocation.x < UIScreen.main.bounds.width/2 {
                    UIScreen.main.brightness = min(1,max(0.02,UIScreen.main.brightness-delta.height/250))
                } else {
                    session.player.volume = min(1,max(0,session.player.volume-Float(delta.height/250)))
                }
            })
    }
    private var tools: some View {
        HStack {
            Button { locked.toggle() } label: { Image(systemName:locked ? "lock.fill" : "lock.open") }
            if !locked {
                Button("−10s") { seek(-10) }
                Button("+10s") { seek(10) }
                if hasNext {
                    Button { savePosition(); session.close(); dismiss(); swipe(0) } label: {
                        Image(systemName:"forward.end.fill")
                    }
                }
                Spacer()
                Menu {
                    ForEach([0.5,0.75,1,1.25,1.5,1.75,2],id: \.self) { rate in
                        Button(String(rate)+"×") { session.player.defaultRate = Float(rate); session.player.rate = Float(rate) }
                    }
                    Button("Zoom") { gravity = .resizeAspectFill }
                    Button(tr("Fit","Einpassen")) { gravity = .resizeAspect }
                    Button(tr("Stretch","Strecken")) { gravity = .resize }
                    ForEach(["intro","recap"],id: \.self) { key in
                        if let end = Double(channel.meta[key] ?? ""),end.isFinite && end>0 {
                            Button(tr("Skip ","Überspringen · ")+key) {
                                session.player.seek(to:CMTime(seconds:end,preferredTimescale:600))
                            }
                        }
                    }
                } label: { Image(systemName:"gearshape") }
            }
        }
    }
    var body: some View {
        ScrollView {
        VStack(spacing:12) {
            HStack {
                Button {
                    savePosition(); session.close(); dismiss()
                } label: { Image(systemName:"xmark.circle.fill").font(.title2) }.accessibilityLabel(tr("Close","Schließen"))
                Spacer()
                VStack { Text(channel.name).font(.headline).lineLimit(1); Text(channel.group).font(.caption).foregroundStyle(.secondary) }
                Spacer()
                ShareLink(item:channel.name) { Image(systemName:"square.and.arrow.up").font(.title3) }.accessibilityLabel(tr("Share name","Sendernamen teilen"))
            }.padding()
            video
            tools
            if session.expired {
                VStack(spacing:10) {
                    Image(systemName:"moon.zzz.fill").font(.title).foregroundStyle(playerAccent)
                    Text(tr("Sleep timer expired","Sleep-Timer abgelaufen")).font(.headline)
                    Text(tr("Playback stopped.","Die Wiedergabe wurde beendet.")).font(.subheadline).foregroundStyle(.secondary)
                    Button(tr("Start playback","Wiedergabe starten")) { failed=false; ready=false; session.play() }.buttonStyle(.borderedProminent)
                }.padding()
            } else if failed {
                Text(tr("Check your connection, provider access and video format.","Dieser Stream kann nicht abgespielt werden. Prüfe Verbindung, Anbieter-Zugang und Videoformat.")).multilineTextAlignment(.center).foregroundStyle(.secondary).padding()
                Button(tr("Retry","Erneut versuchen")) { failed=false; ready=false; session.retry() }.buttonStyle(.borderedProminent)
            } else if !ready {
                ProgressView(tr("Loading stream …","Stream wird geladen …")).padding()
            }
            HStack(spacing:14) {
                Image(systemName:"pip").font(.title2).foregroundStyle(playerAccent)
                VStack(alignment:.leading,spacing:4) {
                    Text(tr("Picture in Picture","Bild-in-Bild")).font(.subheadline.weight(.semibold))
                    Text(AVPictureInPictureController.isPictureInPictureSupported() ? tr("Tap Picture in Picture or switch apps during playback.","Tippe im Player auf das Bild-in-Bild-Symbol oder wechsle bei laufendem Video zur nächsten App.") : tr("Unavailable on this device.","Auf diesem Gerät nicht verfügbar.")).font(.caption).foregroundStyle(.secondary)
                }
                Spacer(minLength:0)
            }.padding(15).background(.white.opacity(0.08),in:RoundedRectangle(cornerRadius:16))
            if session.audioWarning {
                Text(tr("Background playback unavailable.","Hintergrundwiedergabe konnte nicht aktiviert werden.")).font(.caption).foregroundStyle(.orange)
            }
            Menu {
                ForEach(SleepCountdown.options,id:\.self) { minutes in
                    Button("\(minutes) min") { session.scheduleSleep(minutes:minutes) }
                }
                if session.deadline != nil {
                    Divider()
                    Button(tr("Cancel timer","Timer ausschalten"),role:.destructive) { session.cancelSleep() }
                }
            } label: {
                HStack(spacing:14) {
                    Image(systemName:"moon.stars.fill").font(.title2).foregroundStyle(playerAccent)
                    VStack(alignment:.leading,spacing:5) {
                        Text("Sleep-Timer").font(.headline).foregroundStyle(.white)
                        if let deadline=session.deadline {
                            TimelineView(.periodic(from:Date(),by:1)) { context in
                                Text(tr("Stops in ","Stoppt in ") + SleepCountdown.label(until:deadline,now:context.date)).font(.caption.monospacedDigit()).foregroundStyle(playerAccent)
                            }
                        } else { Text(tr("Stop automatically","Automatisch beenden")).font(.caption).foregroundStyle(.secondary) }
                    }
                    Spacer()
                    Text(session.deadline == nil ? tr("Off","Aus") : tr("On","Aktiv")).font(.subheadline.weight(.semibold)).foregroundStyle(playerAccent)
                    Image(systemName:"chevron.down").font(.caption.weight(.bold)).foregroundStyle(.secondary)
                }.padding(15).background(.white.opacity(0.08),in:RoundedRectangle(cornerRadius:16))
            }.disabled(session.expired)
            Spacer(minLength:0)
        }}.padding(.horizontal,16).background(Color.black.ignoresSafeArea())
        .onAppear { if !started { started=true
            if resume > 0 { session.player.seek(to:CMTime(seconds:resume,preferredTimescale:600)) }
            session.play() } }
        // Do not pause on backgrounding: PiP must continue while Telegram is open.
        .onChange(of:scenePhase) { _,_ in session.checkDeadline() }
        .onReceive(NotificationCenter.default.publisher(for:.AVPlayerItemFailedToPlayToEndTime)) { note in
            if let item=note.object as? AVPlayerItem, item === session.player.currentItem { failed=true }
        }
        .onReceive(NotificationCenter.default.publisher(for:.AVPlayerItemDidPlayToEndTime)) { note in
            if let item = note.object as? AVPlayerItem, item === session.player.currentItem {
                report(0,0,true)
                dismiss()
            }
        }
        .onReceive(Timer.publish(every:5,on:.main,in:.common).autoconnect()) { _ in
            let p = session.player.currentTime().seconds
            let d = session.player.currentItem?.duration.seconds ?? 0
            if session.player.rate > 0 && p.isFinite { report(p,d.isFinite ? d : 0,false) }
        }
        .onReceive(NotificationCenter.default.publisher(for:Notification.Name("MancSeek"))) { note in
            if !session.expired,let p = note.object as? Double,p.isFinite,p>=0 {
                session.player.seek(to:CMTime(seconds:p,preferredTimescale:600))
            }
        }
        .onReceive(NotificationCenter.default.publisher(for:Notification.Name("MancSync"))) { note in
            guard !session.expired else { return }
            if note.object as? String == "play" { if session.player.rate == 0 { session.player.play() } }
            else { session.player.pause() }
        }
        .onReceive(Timer.publish(every:1,on:.main,in:.common).autoconnect()) { _ in
            let p = session.player.currentTime().seconds
            if ready && p.isFinite && !session.expired { sample(p,session.player.rate > 0) }
        }
        .task {
            while !Task.isCancelled {
                session.checkDeadline()
                if session.player.currentItem?.status == .failed {
                    if retries < 3 {
                        retries += 1
                        do { try await Task.sleep(nanoseconds:2_000_000_000) } catch { break }
                        if !session.expired { session.retry() }
                    } else { failed=true }
                }
                if session.player.currentItem?.status == .readyToPlay { ready=true }
                do { try await Task.sleep(nanoseconds:500_000_000) } catch { break }
            }
        }
    }
}
