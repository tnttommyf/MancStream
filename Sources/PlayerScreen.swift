import SwiftUI
import AVKit
import AVFoundation
import Combine

var playerAccent:Color {
    let c=Int(UserDefaults.standard.string(forKey:"accent") ?? "2edfd4",radix:16) ?? 0x2edfd4
    return Color(red:Double(c>>16)/255,green:Double((c>>8)&255)/255,blue:Double(c&255)/255)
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

/// Real iOS playback controller with Apple's built-in Picture in Picture controls.
struct NativeVideoPlayer: UIViewControllerRepresentable {
    let player: AVPlayer
    var gravity: AVLayerVideoGravity = .resizeAspect
    var live: LiveActions?
    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let controller = AVPlayerViewController()
        controller.player = player
        controller.showsPlaybackControls = true
        controller.allowsPictureInPicturePlayback = true
        controller.canStartPictureInPictureAutomaticallyFromInline = true
        controller.videoGravity = gravity
        context.coordinator.controls.actions=live
        controller.delegate = context.coordinator
        return controller
    }
    func updateUIViewController(_ controller: AVPlayerViewController, context: Context) {
        context.coordinator.controls.actions=live
        controller.videoGravity = gravity
        if controller.player !== player { controller.player = player }
    }
    func makeCoordinator() -> Coordinator { Coordinator() }
    static func dismantleUIViewController(_ controller:AVPlayerViewController,coordinator:Coordinator){
        coordinator.controls.remove()
    }
    @MainActor final class Coordinator: NSObject, @preconcurrency AVPlayerViewControllerDelegate {
        let controls=FullScreenStations()
        func playerViewController(_ controller:AVPlayerViewController,willBeginFullScreenPresentationWithAnimationCoordinator coordinator:UIViewControllerTransitionCoordinator){
            coordinator.animate(alongsideTransition:nil) { [weak self,weak controller] context in
                if !context.isCancelled,let window=controller?.view.window { self?.controls.attach(to:window) }
            }
        }
        func playerViewController(_ controller:AVPlayerViewController,willEndFullScreenPresentationWithAnimationCoordinator coordinator:UIViewControllerTransitionCoordinator){
            controls.remove()
        }
        func playerViewController(_ playerViewController: AVPlayerViewController,
                                  restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completionHandler: @escaping (Bool) -> Void) {
            // The original player screen remains presented while the user is in another app.
            completionHandler(playerViewController.viewIfLoaded?.window != nil)
        }
    }
}

@MainActor final class PlaybackSession: ObservableObject {
    let player: AVPlayer
    private var url: URL
    private var observation:NSKeyValueObservation?
    private var since:TimeInterval?
    private var stationID=""
    var measure:(String,Double)->Void={_,_ in}
    func track(_ id:String){
        flush(false)
        stationID=id
        if observation==nil {
            observation=player.observe(\.timeControlStatus,options:[.new]) { [weak self] _,change in
                let running=change.newValue == .playing
                let stamp=ProcessInfo.processInfo.systemUptime
                DispatchQueue.main.async { self?.flush(running,stamp) }
            }
        }
    }
    func flush(_ running:Bool,_ stamp:Double=ProcessInfo.processInfo.systemUptime){
        if let since,stamp>since { measure(stationID,stamp-since) }
        since=running ? stamp:nil
    }
    @Published private(set) var expired = false
    @Published private(set) var audioWarning = false

    init(url: URL) {
        self.url = url
        self.player = AVPlayer(url:url)
        player.currentItem?.preferredForwardBufferDuration=5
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
        let item=AVPlayerItem(url:url)
        item.preferredForwardBufferDuration=5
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
        player.pause()
        // Disconnect the underlying live stream, rather than only muting it.
        player.replaceCurrentItem(with:nil)
        try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
    }
}

struct PlayerScreen: View {
    @State private var channel:Channel
    let stations:[Channel]
    let tuned:(String) async -> String
    let displayName:String
    @ObservedObject private var clock=SleepClock.shared
    let resolve:(Channel) async -> URL?
    let favourites:[String]
    let measure:(String,Double)->Void
    @State private var query=""
    @State private var group=""
    @State private var onlyStars=false
    @State private var expanded=false
    @State private var showing=true
    @State private var drawer=false
    @State private var hideTask:Task<Void,Never>?
    private func reveal(){
        hideTask?.cancel()
        showing=true
        hideTask=Task {
            do {try await Task.sleep(nanoseconds:3_500_000_000)} catch {return}
            if !UIAccessibility.isVoiceOverRunning {showing=false}
        }
    }
    @State private var triedAlternate=false
    private var visible:[Channel] {
        let rank=Dictionary(uniqueKeysWithValues:favourites.enumerated().map{($1,$0)})
        let rows=stations.filter { (onlyStars ? rank[$0.id] != nil : group.isEmpty || $0.group==group) &&
            (query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)) }
        return onlyStars ? rows.sorted{rank[$0.id]! < rank[$1.id]!} : rows
    }
    @State private var programme=""
    @State private var notice=false
    @State private var noticeTask:Task<Void,Never>?
    @State private var interrupted=false
    @State private var buffering=true
    @State private var lastPosition=0.0
    @State private var primed=false
    @State private var issue=""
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
    let report: (String,Double,Double,Bool) -> Void
    init(channel:Channel,stations:[Channel]=[],resolve:@escaping(Channel)async->URL?={_ in nil},favourites:[String]=[],measure:@escaping(String,Double)->Void={_,_ in},title:String="",tuned:@escaping(String)async->String={_ in ""},resume:Double = 0,german:Bool = true,hasNext:Bool = false,swipe:@escaping(Int)->Void = {_ in},sample:@escaping(Double,Bool)->Void = {_,_ in},report:@escaping(String,Double,Double,Bool)->Void = {_,_,_,_ in}) {
        self.resume = resume
        self.german = german
        self.hasNext = hasNext
        self.swipe = swipe
        self.sample = sample
        self.report = report
        _channel=State(initialValue:channel)
        self.stations=stations
        self.resolve=resolve
        self.favourites=favourites
        self.measure=measure
        _group=State(initialValue:channel.group)
        _onlyStars=State(initialValue:favourites.contains(channel.id))
        _lastPosition=State(initialValue:resume)
        self.tuned=tuned
        self.displayName=title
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
        if p.isFinite && p > 0 { report(channel.id,p,d.isFinite ? d : 0,false) }
    }
    private var live:LiveActions? {
        guard !stations.isEmpty,!locked else { return nil }
        return LiveActions(stations:visible,current:channel,programme:programme,showNotice:notice,german:german,step:step,choose:switchTo)
    }
    private func step(_ delta:Int) {
        let stations=visible
        guard let i=stations.firstIndex(where:{$0.id==channel.id}) else { if let first=stations.first {switchTo(first)};return }
        switchTo(stations[(i+delta+stations.count)%stations.count])
    }
    private func switchTo(_ next:Channel) {
        guard next.id != channel.id else { return }
        session.track(next.id)
        channel=next
        failed=false; ready=false; retries=0; primed=false; interrupted=false
        buffering=true;lastPosition=0;issue=""
        session.tune(next.url)
        UISelectionFeedbackGenerator().selectionChanged()
        announce()
    }
    private func announce(){
        noticeTask?.cancel()
        programme="";notice=true
        let id=channel.id
        noticeTask=Task {
            let title=await tuned(id)
            guard !Task.isCancelled,id==channel.id else { return }
            programme=title
            do { try await Task.sleep(nanoseconds:3_000_000_000) } catch { return }
            notice=false
        }
    }
    private var video: some View {
        NativeVideoPlayer(player:session.player,gravity:gravity,live:live)
            .aspectRatio(expanded ? nil : 16/9,contentMode:.fit)
            .simultaneousGesture(TapGesture().onEnded { if expanded {reveal()} })
            .overlay(alignment:.topLeading) {
                if notice { StationNotice(station:channel,programme:programme).allowsHitTesting(false) }
            }
            .allowsHitTesting(!locked)
            .simultaneousGesture(SpatialTapGesture(count:2).onEnded { event in
                if !locked { seek(event.location.x < UIScreen.main.bounds.width/2 ? -10 : 10) }
            })
            .simultaneousGesture(DragGesture(minimumDistance:25).onEnded { event in
                guard !locked else { return }
                let delta = event.translation
                if abs(delta.width) > abs(delta.height) {
                    if abs(delta.width)>90 && abs(delta.width)>2*abs(delta.height) && event.startLocation.y>32 && event.startLocation.y<UIScreen.main.bounds.width*0.42 {
                        step(delta.width < 0 ? 1 : -1)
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
                if stations.isEmpty {
                    Button("−10s") { seek(-10) }
                    Button("+10s") { seek(10) }
                } else {
                    Button { step(-1) } label:{ Image(systemName:"backward.end.fill").frame(width:44,height:44) }.accessibilityLabel(tr("Previous channel","Vorheriger Sender"))
                    Button { step(1) } label:{ Image(systemName:"forward.end.fill").frame(width:44,height:44) }.accessibilityLabel(tr("Next channel","Nächster Sender"))
                }
                if hasNext {
                    Button { savePosition(); session.close(); dismiss(); swipe(0) } label: {
                        Image(systemName:"forward.end.fill")
                    }
                }
                Spacer()
                Button { expanded=true;reveal() } label:{Image(systemName:"arrow.up.left.and.arrow.down.right")}
                    .accessibilityLabel(tr("Full screen","Vollbild"))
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
    @ViewBuilder private var overlay:some View {
        if expanded {
            ZStack(alignment:.topTrailing) {
                if drawer {
                    ScrollView {StationList(stations:visible,current:channel.id){ next in
                        switchTo(next);drawer=false;reveal()
                    }}.padding(.top,52).frame(maxWidth:UIScreen.main.bounds.width*0.68).background(.black.opacity(0.94))
                }
                if showing || drawer {
                    HStack(spacing:16) {
                        if !stations.isEmpty {
                            Button { step(-1);reveal() } label:{Image(systemName:"backward.end.fill")}
                            Button {drawer.toggle();reveal()} label:{Image(systemName:"list.bullet")}
                            Button { step(1);reveal() } label:{Image(systemName:"forward.end.fill")}
                        }
                        Button {expanded=false;drawer=false} label:{ Image(systemName:"xmark.circle.fill").font(.title2) }
                            .accessibilityLabel(tr("Exit full screen","Vollbild schließen"))
                    }.padding(12).background(.black.opacity(0.75),in:Capsule())
                }
            }.frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.topTrailing)
            if let date=clock.deadline {
                Text(date,style:.timer).font(.caption.monospacedDigit()).padding(6).background(.black.opacity(0.6))
                    .frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.bottomLeading).allowsHitTesting(false)
            }
        }
    }
    var body: some View {
        VStack(spacing:expanded ? 0:6) {
            if !expanded {
            HStack {
                Button {
                    savePosition(); session.close(); dismiss()
                } label: { Image(systemName:"xmark.circle.fill").font(.title2) }.accessibilityLabel(tr("Close","Schließen"))
                Spacer()
                VStack { Text(stations.isEmpty && !displayName.isEmpty ? displayName : channel.name).font(.headline).lineLimit(1); Text(channel.group).font(.caption).foregroundStyle(.secondary) }
                Spacer()
                ShareLink(item:channel.name) { Image(systemName:"square.and.arrow.up").font(.title3) }.accessibilityLabel(tr("Share name","Sendernamen teilen"))
            }.padding(.vertical,4)
            }
            video.frame(maxWidth:.infinity,maxHeight:expanded || stations.isEmpty ? .infinity : UIScreen.main.bounds.height*0.34)
                .overlay {overlay}
            if !expanded {
            tools
            if session.expired {
                VStack(spacing:10) {
                    Image(systemName:"moon.zzz.fill").font(.title).foregroundStyle(playerAccent)
                    Text(tr("Sleep timer expired","Sleep-Timer abgelaufen")).font(.headline)
                    Text(tr("Playback stopped.","Die Wiedergabe wurde beendet.")).font(.subheadline).foregroundStyle(.secondary)
                    Button(tr("Start playback","Wiedergabe starten")) { failed=false; ready=false; session.play() }.buttonStyle(.borderedProminent)
                }.padding()
            } else if failed {
                Text(issue.isEmpty ? tr("Check your connection, provider access and video format.","Dieser Stream kann nicht abgespielt werden. Prüfe Verbindung, Anbieter-Zugang und Videoformat.") : issue).multilineTextAlignment(.center).foregroundStyle(.secondary).padding()
                Button(tr("Retry","Erneut versuchen")) { failed=false; ready=false; retries=0; interrupted=false; session.retry(from:lastPosition) }.buttonStyle(.borderedProminent)
            } else if !ready || buffering {
                ProgressView(tr("Loading stream …","Stream wird geladen …")).padding()
            }
            if session.audioWarning {
                Text(tr("Background playback unavailable.","Hintergrundwiedergabe konnte nicht aktiviert werden.")).font(.caption).foregroundStyle(.orange)
            }
            Menu {
                ForEach(SleepCountdown.options,id:\.self) { minutes in
                    Button("\(minutes) min") { clock.set(Date().addingTimeInterval(Double(minutes*60))) }
                }
                if clock.deadline != nil {
                    Divider()
                    Button(tr("Cancel timer","Timer ausschalten"),role:.destructive) { clock.set(nil) }
                }
            } label: {
                HStack {
                    Image(systemName:"moon.stars.fill")
                    Text(tr("Sleep timer","Sleep-Timer"))
                    if let deadline=clock.deadline {
                        TimelineView(.periodic(from:Date(),by:1)) { context in
                            Text(SleepCountdown.label(until:deadline,now:context.date)).monospacedDigit()
                        }
                    }
                }.font(.subheadline).padding(7).background(.white.opacity(0.1),in:Capsule())
            }
            if !stations.isEmpty {
                HStack {
                    TextField(tr("Search","Suche"),text:$query).textFieldStyle(.roundedBorder)
                    Menu {
                        Button(tr("All","Alle")){ group="";onlyStars=false }
                        ForEach(Array(Set(stations.map{$0.group})).sorted(),id:\.self){name in
                            Button(name){group=name;onlyStars=false}
                        }
                    } label:{Image(systemName:"line.3.horizontal.decrease.circle")}
                    Button {onlyStars.toggle()} label:{Image(systemName:onlyStars ? "star.fill":"star")}
                }
                ScrollView { StationList(stations:visible,current:channel.id,choose:switchTo) }.disabled(locked)
            }
            Spacer(minLength:0)
            }
        }.onChange(of:failed){_,value in if value {expanded=false}}
        .onChange(of:session.expired){_,value in if value {expanded=false}}
        .padding(.horizontal,expanded ? 0:12).background(Color.black.ignoresSafeArea()).tint(playerAccent).preferredColorScheme(.dark)
        .onAppear { if !started { started=true
            session.measure=measure
            session.track(channel.id)
            if channel.category != .live && resume.isFinite { session.player.seek(to:CMTime(seconds:resume,preferredTimescale:600)) }
            session.play(); if !stations.isEmpty { announce() } } }
        .onDisappear { hideTask?.cancel() }
        // Do not pause on backgrounding: PiP must continue while Telegram is open.
        .onChange(of:scenePhase) { _,_ in session.checkDeadline() }
        .onReceive(NotificationCenter.default.publisher(for:.AVPlayerItemFailedToPlayToEndTime)) { note in
            if let item=note.object as? AVPlayerItem, item === session.player.currentItem { interrupted=true }
        }
        .onReceive(NotificationCenter.default.publisher(for:.AVPlayerItemDidPlayToEndTime)) { note in
            if let item = note.object as? AVPlayerItem, item === session.player.currentItem {
                if !stations.isEmpty { interrupted=true;return }
                clock.check(); if session.expired { return }; session.flush(false)
                session.close()
                report(channel.id,0,0,true)
                dismiss()
            }
        }
        .onReceive(Timer.publish(every:5,on:.main,in:.common).autoconnect()) { _ in
            let p = session.player.currentTime().seconds
            let d = session.player.currentItem?.duration.seconds ?? 0
            session.flush(session.player.timeControlStatus == .playing)
            if session.player.timeControlStatus == .playing && p.isFinite { report(channel.id,p,d.isFinite ? d : 0,false) }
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
                if let item=session.player.currentItem,!failed {
                    let player=session.player
                    if item.status == .failed || interrupted {
                        if !triedAlternate,channel.category != .live {
                            triedAlternate=true
                            var alternative=channel.alternate
                            if alternative==nil { alternative=await resolve(channel) }
                            guard !Task.isCancelled,player.currentItem === item,!session.expired else {continue}
                            if let url=alternative,url != channel.url {
                                interrupted=false; session.tune(url)
                                if lastPosition>0 { await player.seek(to:CMTime(seconds:lastPosition,preferredTimescale:600)) }
                                continue
                            }
                        }
                        let error=item.error as NSError?
                        let code=(error?.userInfo[NSUnderlyingErrorKey] as? NSError)?.code ?? error?.code
                        let status=item.errorLog()?.events.last?.errorStatusCode ?? 0
                        if code == NSURLErrorTimedOut { issue=tr("Stream timed out.","Zeitüberschreitung beim Stream.") }
                        else if code == NSURLErrorNotConnectedToInternet { issue=tr("No internet connection.","Keine Internetverbindung.") }
                        else if code == NSURLErrorCannotConnectToHost { issue=tr("Cannot reach the provider.","Anbieter nicht erreichbar.") }
                        else if code == -1022 {issue=tr("iOS blocked an insecure connection.","iOS blockiert eine unsichere Verbindung.")}
                        else if code == -1200 || code == -1202 {issue=tr("TLS or certificate error.","TLS- oder Zertifikatsfehler.")}
                        else if code == NSURLErrorHTTPTooManyRedirects { issue=tr("Redirect loop.","Weiterleitungsschleife.") }
                        else if [401,403].contains(status) { issue=tr("Stream access denied","Streamzugriff verweigert")+" (HTTP "+String(status)+")" }
                        else if status==416 { issue=tr("The provider rejected the requested byte range.","Der Anbieter hat den angeforderten Dateibereich abgelehnt.") }
                        else if status==404 { issue=tr("Stream missing. Refresh the playlist.","Stream fehlt. Playlist aktualisieren.")+" (404)" }
                        else if status>=400 { issue="HTTP "+String(status) }
                        else if [-11828,-11829,-11833,-11838].contains(error?.code ?? 0) { issue=tr("AVPlayer cannot open this format or codec.","AVPlayer kann dieses Format oder diesen Codec nicht öffnen.") }
                        else { issue=tr("Playback interrupted","Wiedergabe unterbrochen")+" · AVPlayer "+String(code ?? status) }
                        if retries<3 && ![401,403,404,415].contains(status) && ![-11828,-11833].contains(error?.code ?? 0) {
                            retries+=1
                            ready=false;buffering=true
                            do { try await Task.sleep(nanoseconds:2_000_000_000) } catch { break }
                            if !session.expired && player.currentItem === item {
                                interrupted=false;primed=false
                                session.retry(from:lastPosition)
                            }
                        } else { failed=true }
                    } else {
                        ready=item.status == .readyToPlay
                        buffering=player.timeControlStatus == .waitingToPlayAtSpecifiedRate
                        let p=player.currentTime().seconds
                        if ready && p.isFinite {
                            if stations.isEmpty && p>0 { lastPosition=p }
                            if !primed && buffering && player.reasonForWaitingToPlay == .toMinimizeStalls &&
                                item.loadedTimeRanges.contains(where: {
                                    let r=$0.timeRangeValue
                                    return r.start.seconds<=p && r.end.seconds-p>=2.5
                                }) {
                                primed=true
                                player.playImmediately(atRate:player.defaultRate)
                            }
                            if player.timeControlStatus == .playing {
                                primed=true
                                item.preferredForwardBufferDuration=0
                            }
                        }
                    }
                }
                do { try await Task.sleep(nanoseconds:500_000_000) } catch { break }
            }
        }
    }
}
