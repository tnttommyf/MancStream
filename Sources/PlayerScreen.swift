import OSLog
import SwiftUI
import AVKit
import AVFoundation
import Combine
import KSPlayer

var playerAccent:Color {
    let c=Int(UserDefaults.standard.string(forKey:"accent") ?? "2edfd4",radix:16) ?? 0x2edfd4
    return Color(red:Double(c>>16)/255,green:Double((c>>8)&255)/255,blue:Double(c&255)/255)
}
/// Real iOS playback controller with Apple's built-in Picture in Picture controls.
struct NativeVideoPlayer: UIViewControllerRepresentable {
    let player: AVPlayer
    var gravity: AVLayerVideoGravity = .resizeAspect
    var live: LiveActions?
    var display: ((AVPlayerViewController)->Void)? = nil
    var transition:()->Void
    var liveTransition: (Bool) -> Void = { _ in }
    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let controller = AVPlayerViewController()
        controller.player = player
        display?(controller)
        context.coordinator.observe(controller)
        controller.showsPlaybackControls = true
        controller.allowsPictureInPicturePlayback = true
        controller.canStartPictureInPictureAutomaticallyFromInline = true
        controller.videoGravity = gravity
        context.coordinator.requestedGravity = gravity
        context.coordinator.controls.actions=live
        controller.delegate = context.coordinator
        return controller
    }
    func updateUIViewController(_ controller: AVPlayerViewController, context: Context) {
        context.coordinator.controls.actions=live
        // Preserve AVKit's own zoom across progress and overlay updates.
        if context.coordinator.requestedGravity != gravity {
            context.coordinator.requestedGravity = gravity
            controller.videoGravity = gravity
        }
        if controller.player !== player { controller.player = player }
    }
    func makeCoordinator() -> Coordinator { Coordinator(transition,liveTransition) }
    static func dismantleUIViewController(_ controller:AVPlayerViewController,coordinator:Coordinator){
        coordinator.controls.remove()
    }
    @MainActor final class Coordinator: NSObject, @preconcurrency AVPlayerViewControllerDelegate {
        var requestedGravity: AVLayerVideoGravity?
        let transition:()->Void
        let liveTransition:(Bool)->Void
        init(_ transition:@escaping()->Void,_ liveTransition:@escaping(Bool)->Void){
            self.transition=transition
            self.liveTransition=liveTransition
            super.init()
        }
        func playerViewControllerDidStartPictureInPicture(_ controller:AVPlayerViewController){liveTransition(false)}
        func playerViewControllerDidStopPictureInPicture(_ controller:AVPlayerViewController){liveTransition(false)}
        func playerViewControllerWillStartPictureInPicture(_ playerViewController:AVPlayerViewController){transition();liveTransition(true)}
        func playerViewControllerWillStopPictureInPicture(_ playerViewController:AVPlayerViewController){transition();liveTransition(true)}
        func playerViewController(_ playerViewController:AVPlayerViewController,failedToStartPictureInPictureWithError error:Error){
            liveTransition(false)
            PlaybackSession.log.error("PiP error code \((error as NSError).code,privacy:.public)")
        }
        let controls=FullScreenStations()
        var readiness:NSKeyValueObservation?
        func observe(_ controller:AVPlayerViewController){
            var began=Date()
            readiness=controller.observe(\.isReadyForDisplay,options:[.new]){ _,change in
                if change.newValue==true {Timings.record("firstFrame",began)}
                else {began=Date()}
            }
        }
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

struct PlayerScreen: View {
    @State private var channel:Channel
    let stations:[Channel]
    let tuned:(String) async -> String
    let displayName:String
    @ObservedObject private var clock=SleepClock.shared
    let resolve:(Channel) async -> URL?
    @State private var favourites:[String]
    let measure:(String,Double)->Void
    @State private var query=""
    @State private var group:String?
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
    @State private var decoderStart=Date()
    @State private var health=StreamHealth()
    @State private var fallbackAttempted=false
    @State private var triedAlternate=false
    private static func stationKey(_ name:String)->String {
        let folded=name.folding(options:[.caseInsensitive,.diacriticInsensitive,.widthInsensitive],locale:Locale(identifier:"en_US_POSIX"))
        return folded.components(separatedBy:CharacterSet.alphanumerics.inverted).joined()
    }
    private var visible:[Channel] {
        let term=Self.stationKey(query)
        if !term.isEmpty {return stations.filter {Self.stationKey($0.name).contains(term)}}
        guard let group else {return stations}
        return stations.filter {$0.group == group}
    }
    @State private var liveListReady=false
    @State private var programme=""
    @State private var notice=false
    @State private var noticeTask:Task<Void,Never>?
    @State private var liveEndError:NSError?
    @State private var liveErrorItem:ObjectIdentifier?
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
    let autoPlay:Bool
    let accent:Color
    let languages:TrackPreferences
    let guide:(Channel) async -> [LiveProgramme]
    let mark:(String,Bool)->Void
    let advance:(Bool)->Void
    @State private var cancelled=false
    @State private var leaving=false
    @State private var nextSeconds:Int?
    @State private var reachedEnd=false
    @State private var episodeSource:ObjectIdentifier?
    @State private var observedDuration=0.0
    @State private var observedPosition=0.0
    @State private var observedAt=0.0
    @State private var tracksOpen=false
    @StateObject private var captions=SubtitleModel()
    let sample: (Double,Bool) -> Void
    let report: (String,Double,Double,Bool) -> Void
    init(channel:Channel,stations:[Channel]=[],resolve:@escaping(Channel)async->URL?={_ in nil},favourites:[String]=[],measure:@escaping(String,Double)->Void={_,_ in},title:String="",tuned:@escaping(String)async->String={_ in ""},resume:Double = 0,german:Bool = true,hasNext:Bool = false,autoPlay:Bool=true,initialFull:Bool=false,accent:Color=playerAccent,languages:TrackPreferences=TrackPreferences(),guide:@escaping(Channel) async -> [LiveProgramme]={_ in []},mark:@escaping(String,Bool)->Void={_,_ in},advance:@escaping(Bool)->Void={_ in},sample:@escaping(Double,Bool)->Void = {_,_ in},report:@escaping(String,Double,Double,Bool)->Void = {_,_,_,_ in}) {
        self.resume = resume
        self.german = german
        self.hasNext = hasNext
        self.autoPlay=autoPlay
        self.accent=accent
        self.languages=languages
        self.guide=guide
        self.mark=mark
        self.advance=advance
        _expanded=State(initialValue:initialFull)
        self.sample = sample
        self.report = report
        _channel=State(initialValue:channel)
        self.stations=stations
        self.resolve=resolve
        _favourites=State(initialValue:favourites)
        self.measure=measure
        _group=State(initialValue:channel.group)
        _lastPosition=State(initialValue:resume)
        self.tuned=tuned
        self.displayName=title
        _session = StateObject(wrappedValue:PlaybackSession(url:channel.url,live:channel.category == .live,directTransport:!stations.isEmpty && Self.transport(channel)))
    }
    @State private var locked = false
    @State private var retries = 0
    @State private var gravity: AVLayerVideoGravity = .resizeAspect
    private func tr(_ en:String,_ de:String)->String { german ? de : en }
    private func seek(_ delta:Double) {
        let p = session.position
        if p.isFinite { session.seekTo(max(0,p+delta)) }
        UIImpactFeedbackGenerator(style:.light).impactOccurred()
    }
    private func savePosition() {
        let p = session.position
        let d = session.duration
        if p.isFinite && p > 0 { report(channel.id,p,d.isFinite ? d : 0,false) }
    }
    private var live:LiveActions? {
        guard !stations.isEmpty,!locked else { return nil }
        return LiveActions(stations:visible,current:channel,programme:programme,showNotice:notice,german:german,step:step,choose:switchTo)
    }
    private func step(_ delta:Int) {
        let stations=self.stations.filter {$0.group == channel.group}
        guard let i=stations.firstIndex(where:{$0.id==channel.id}) else { if let first=stations.first {switchTo(first)};return }
        switchTo(stations[(i+delta+stations.count)%stations.count])
    }
    private static func liveVideo(_ channel:Channel)->Bool {
        channel.category == .live && !["type","tvg-type"].contains { channel.meta[$0]?.lowercased() == "radio" }
                                && (channel.group+" "+channel.name).range(of:#"(?i)\bradio\b"#,options:.regularExpression) == nil
    }
    private static func transport(_ channel:Channel)->Bool {
        liveVideo(channel) && ["http","https"].contains(channel.url.scheme?.lowercased() ?? "")
            && ["ts","mpegts","m2ts"].contains(channel.url.pathExtension.lowercased())
    }
    private func startTransport(_ station:Channel) {
        fallbackAttempted=true
        decoderStart=Date()
        session.playTransport(station.url)
    }
    private func switchTo(_ next:Channel) {
        group=next.group
        guard next.id != channel.id else { return }
        health=StreamHealth()
        session.track(next.id)
        channel=next
        fallbackAttempted=false
        failed=false; ready=false; retries=0; primed=false; interrupted=false
        buffering=true;lastPosition=0;issue=""
        liveEndError=nil; liveErrorItem=nil
        if Self.transport(next) {startTransport(next)} else {session.tune(next.url)}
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
    private var currentEpisodeSource:ObjectIdentifier? {
        if let decoder=session.decoder {return ObjectIdentifier(decoder)}
        return session.player.currentItem.map { ObjectIdentifier($0) }
    }
    private func observeEpisode(_ p:Double){
        guard let source=currentEpisodeSource else{return}
        if source != episodeSource {
            episodeSource=source
            observedDuration=0
            observedAt=0
        }
        let d=session.duration
        if d.isFinite && d>observedDuration {observedDuration=d}
        if session.running && p.isFinite && p>0 {
            observedPosition=p
            observedAt=ProcessInfo.processInfo.systemUptime
        }
    }
    private var confirmedEnd:Bool {
        guard episodeSource != nil,episodeSource==currentEpisodeSource,!failed,!session.expired else{return false}
        if let decoder=session.decoder {
            guard decoder.playbackState == .finished,session.decoderFailure==nil else{return false}
        }else{
            guard let item=session.player.currentItem,item.status == .readyToPlay,item.error==nil,
                  session.player.timeControlStatus == .paused else{return false}
        }
        return Self.atEpisodeEnd(session.position,session.duration,observedDuration,observedPosition,
                                 ProcessInfo.processInfo.systemUptime-observedAt)
    }
    // A terminal callback alone also occurs on truncated sources.
    private static func atEpisodeEnd(_ position:Double,_ duration:Double,_ longest:Double,_ last:Double,_ age:Double)->Bool {
        duration.isFinite && duration>0 && longest>0 && duration+0.5>=longest &&
        abs(position-duration)<=0.5 && age>=0 && age<=3 &&
        last>0 && last<=position+0.5 && position-last<=age*2+0.5
    }
    private func episodeEnded(){
        guard !leaving,!reachedEnd,confirmedEnd else{return}
        if hasNext && autoPlay && !cancelled && !locked {
            nextSeconds=0
            reachedEnd=true
        }else{finishEpisode()}
    }
    private func finishEpisode(manual:Bool=false){
        clock.check()
        guard !leaving,!session.expired else{return}
        if !manual && !confirmedEnd {reachedEnd=false;nextSeconds=nil;return}
        leaving=true
        if manual {savePosition()} else {session.flush(false);report(channel.id,0,0,true)}
        if hasNext && channel.category == .series && (manual || (autoPlay && !cancelled)){
            advance(expanded)
        }
        session.close()
        dismiss()
    }
    private var nextButton:some View {
        Button {finishEpisode(manual:true)} label:{
            Image(systemName:"forward.end.fill").font(.system(size:24,weight:.bold))
                .frame(width:48,height:48).contentShape(Rectangle())
        }.accessibilityLabel(tr("Next episode","Nächste Folge"))
    }
    @ViewBuilder private var extras:some View {
        if channel.category != .live && !locked {
            if let engine=session.decoder {
                EmbeddedCaptions(model:captions,engine:engine).allowsHitTesting(false)
            }
            if !expanded || showing {
                HStack(spacing:6){
                    if expanded && hasNext && channel.category == .series {
                        Button("−10s"){seek(-10)}
                        Button("+10s"){seek(10)}
                        nextButton
                    }
                    Button{tracksOpen=true} label:{
                        Image(systemName:"ellipsis.circle.fill").font(.title2).frame(width:44,height:44)
                    }.accessibilityLabel(tr("Audio and subtitles","Ton und Untertitel"))
                }.padding(.horizontal,6).background(.black.opacity(0.65),in:Capsule())
                .padding(.bottom,64).padding(.trailing,10)
                .frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.bottomTrailing)
            }
            if let seconds=nextSeconds,!cancelled,!session.expired {
                HStack {
                    Button{finishEpisode(manual:!reachedEnd)} label:{
                        VStack{
                            Text(tr("Next episode in ","Nächste Folge in ")+String(seconds)+tr(" seconds"," Sekunden")).font(.subheadline.bold()).monospacedDigit()
                            ProgressView(value:Double(10-seconds),total:10).tint(accent)
                        }.frame(maxWidth:246)
                    }
                    Button{cancelled=true;nextSeconds=nil}label:{Image(systemName:"xmark.circle.fill").frame(width:44,height:44)}
                        .accessibilityLabel(tr("Cancel","Abbrechen"))
                }.padding(9).background(.black.opacity(0.9),in:RoundedRectangle(cornerRadius:16))
                .overlay(RoundedRectangle(cornerRadius:16).stroke(accent)).foregroundStyle(accent)
                .padding(.horizontal,8).frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.top)
            }
        }
    }
    @GestureState private var brightnessOrigin:CGFloat?
    private static func swipeBrightness(_ initial:CGFloat,_ dy:CGFloat)->CGFloat {
        min(1,max(0,initial-dy/250))
    }
    private var video: some View {
        PlaybackViewport(expanded:expanded) {
            if let engine=session.decoder {
                DecoderSurface(engine:engine,gravity:gravity)
                    .id(channel.category == .live ? ObjectIdentifier(engine) : nil)
                    .overlay {
                        if !locked && (!expanded || showing) { DecoderControls(engine:engine,german:german) }
                    }
            } else { NativeVideoPlayer(player:session.player,gravity:gravity,live:live,display:{ controller in if channel.category == .live {session.liveDisplay=controller} },transition:session.protectTransition,liveTransition:session.livePictureTransition) }
        }
            .simultaneousGesture(TapGesture().onEnded { if expanded {reveal()} })
            .overlay(alignment:.topLeading) {
                if notice { StationNotice(station:channel,programme:programme).allowsHitTesting(false) }
            }
            .allowsHitTesting(!locked)
            .simultaneousGesture(SpatialTapGesture(count:2).onEnded { event in
                if !locked { expanded.toggle();drawer=false;reveal() }
            })
            .simultaneousGesture(DragGesture(minimumDistance:25)
                .updating($brightnessOrigin) { event,origin,_ in
                    guard !locked,event.startLocation.x<UIScreen.main.bounds.width/2,
                          abs(event.translation.height)>=abs(event.translation.width) else {return}
                    let initial=origin ?? UIScreen.main.brightness
                    origin=initial
                    UIScreen.main.brightness=Self.swipeBrightness(initial,event.translation.height)
                }
                .onEnded { event in
                guard !locked else { return }
                let delta = event.translation
                if abs(delta.width) > abs(delta.height) {
                    if abs(delta.width)>90 && abs(delta.width)>2*abs(delta.height) && event.startLocation.y>32 && event.startLocation.y<UIScreen.main.bounds.width*0.42 {
                        step(delta.width < 0 ? 1 : -1)
                    }
                } else if event.startLocation.x >= UIScreen.main.bounds.width/2 {
                    let volume=session.decoder?.playbackVolume ?? session.player.volume
                    let next=min(1,max(0,volume-Float(delta.height/250)))
                    if let engine=session.decoder {engine.playbackVolume=next}else{session.player.volume=next}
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
                if hasNext && channel.category == .series {
                    nextButton
                }
                Spacer()
                Button { expanded=true;reveal() } label:{Image(systemName:"arrow.up.left.and.arrow.down.right")}
                    .accessibilityLabel(tr("Full screen","Vollbild"))
                Menu {
                    ForEach([0.5,0.75,1,1.25,1.5,1.75,2],id: \.self) { rate in
                        Button(String(rate)+"×") { if let engine=session.decoder { engine.playbackRate=Float(rate) } else { session.player.defaultRate = Float(rate); session.player.rate = Float(rate) } }
                    }
                    Button("Zoom") { gravity = .resizeAspectFill }
                    Button(tr("Fit","Einpassen")) { gravity = .resizeAspect }
                    Button(tr("Stretch","Strecken")) { gravity = .resize }
                    ForEach(["intro","recap"],id: \.self) { key in
                        if let end = Double(channel.meta[key] ?? ""),end.isFinite && end>0 {
                            Button(tr("Skip ","Überspringen · ")+key) {
                                session.seekTo(end)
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
                TimelineView(.periodic(from:Date(),by:1)){tick in Text(SleepCountdown.label(until:date,now:tick.date))}.font(.caption.monospacedDigit()).padding(6).background(.black.opacity(0.6))
                    .frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.bottomLeading).allowsHitTesting(false)
            }
        }
    }
    private var layout:some View {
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
                .overlay {extras}
                .sheet(isPresented:$tracksOpen){
                    TrackPicker(session:session,model:captions,preferences:languages,german:german)
                }
                .task(id:ready){
                    if ready && channel.category == .series {await languages.restore(session,captions)}
                }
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
                Button(tr("Retry","Erneut versuchen")) { failed=false; ready=false; retries=0; interrupted=false; triedAlternate=false; fallbackAttempted=false;health=StreamHealth(); session.retry(from:lastPosition) }.buttonStyle(.borderedProminent)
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
                        Button(tr("All","Alle")){ group=nil }
                        ForEach(Array(Set(stations.map{$0.group})).sorted(),id:\.self){name in
                            Button(name){group=name}
                        }
                    } label:{Image(systemName:"line.3.horizontal.decrease.circle")}

                }
                ScrollView {
                    LazyVStack(alignment:.leading,spacing:4){
                        ForEach(visible){station in
                            ProgrammeRow(station:station,current:station.id==channel.id,german:german,
                                favourite:favourites.contains(station.id),tint:accent,canLoad:liveListReady,load:guide,toggle:{
                                    let flag = !favourites.contains(station.id)
                                    if flag {favourites.append(station.id)} else {favourites.removeAll{$0==station.id}}
                                    mark(station.id,flag)
                                },choose:{switchTo(station)})
                        }
                    }
                }.disabled(locked)
            }
            Spacer(minLength:0)
            }
        }
    }
    var body:some View {
        layout.onChange(of:failed){_,value in if value {expanded=false}}
        .onChange(of:session.expired){_,value in if value {expanded=false}}
        .padding(.horizontal,expanded ? 0:12).background(Color.black.ignoresSafeArea()).tint(playerAccent).preferredColorScheme(.dark)
        .onAppear { if !started { started=true
            session.measure=measure
            session.track(channel.id)
            if channel.category != .live && resume>0 && resume.isFinite { session.player.seek(to:CMTime(seconds:resume,preferredTimescale:600)) }
            if !stations.isEmpty && Self.transport(channel) {startTransport(channel)} else {session.play()}
            if !stations.isEmpty { announce() } } }
        .onDisappear { hideTask?.cancel() }
        // Do not pause on backgrounding: PiP must continue while Telegram is open.
        .onChange(of:scenePhase) { _,_ in session.checkDeadline();session.protectTransition() }
        .onReceive(NotificationCenter.default.publisher(for:UIApplication.willResignActiveNotification)) { _ in
            session.shareVideoAudio(true)
        }
        .onReceive(NotificationCenter.default.publisher(for:UIApplication.didBecomeActiveNotification)) { _ in
            session.shareVideoAudio(false)
        }
        .onReceive(NotificationCenter.default.publisher(for:AVAudioSession.interruptionNotification)){session.interruption($0)}
        .onReceive(NotificationCenter.default.publisher(for:.AVPlayerItemFailedToPlayToEndTime)) { note in
            if let item=note.object as? AVPlayerItem, item === session.player.currentItem {
                if channel.category == .live {
                    liveErrorItem=ObjectIdentifier(item)
                    liveEndError=note.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? NSError
                }
                interrupted=true
            }
        }
        .onReceive(NotificationCenter.default.publisher(for:.AVPlayerItemDidPlayToEndTime)) { note in
            if let item = note.object as? AVPlayerItem, item === session.player.currentItem {
                if channel.category == .live { interrupted=true;return }
                if channel.category == .series {if session.decoder==nil {episodeEnded()};return}
                clock.check(); if session.expired { return }; session.flush(false)
                session.close()
                report(channel.id,0,0,true)
                dismiss()
            }
        }
        .onReceive(Timer.publish(every:5,on:.main,in:.common).autoconnect()) { _ in
            let p = session.position
            let d = session.duration
            session.flush(session.running)
            if session.running && p.isFinite { report(channel.id,p,d.isFinite ? d : 0,false) }
        }
        .onReceive(NotificationCenter.default.publisher(for:Notification.Name("MancSeek"))) { note in
            if !session.expired,let p = note.object as? Double,p.isFinite,p>=0 {
                session.seekTo(p)
            }
        }
        .onReceive(NotificationCenter.default.publisher(for:Notification.Name("MancSync"))) { note in
            guard !session.expired else { return }
            if let engine=session.decoder { if note.object as? String=="play"{engine.play()}else{engine.pause()};return }
            if note.object as? String == "play" { if session.player.rate == 0 { session.player.play() } }
            else { session.player.pause() }
        }
        .onReceive(Timer.publish(every:1,on:.main,in:.common).autoconnect()) { _ in
            let p = session.position
            if channel.category == .series && !reachedEnd {observeEpisode(p)}
            if ready && p.isFinite && !session.expired { sample(p,session.running) }
            if channel.category == .series && hasNext && autoPlay && !cancelled && !leaving && !reachedEnd && ready && !session.expired {
                let left=session.duration-p
                nextSeconds=left.isFinite && session.duration>0 && left<=10 && left>=0 ? Int(ceil(left)):nil
            }
        }
        .task(id:reachedEnd) {
            guard reachedEnd else{return}
            do {try await Task.sleep(nanoseconds:250_000_000)} catch {return}
            finishEpisode()
        }
        .task { await monitor() }
    }
    private static func liveDecoderError(_ error:NSError?,_ event:NSError?,_ log:Int)->Bool {
        if (400...599).contains(log) {return false}
        var found = log == -12312
        for root in [error,event] {
            var next=root
            var seen=Set<ObjectIdentifier>()
            while let e=next,seen.insert(ObjectIdentifier(e)).inserted {
                if e.domain == NSURLErrorDomain {return false}
                if [-12312,-11850,-12847,-12938].contains(e.code) {found=true}
                next=e.userInfo[NSUnderlyingErrorKey] as? NSError
            }
        }
        return found
    }
    private static func liveResume(_ position:Double, _ ranges:[(Double,Double)]) -> Double? {
        guard position.isFinite, position >= 0 else { return nil }
        var target:Double?
        for (start,end) in ranges where start.isFinite && end.isFinite && end > start {
            if start <= position && position < end { return nil }
            if start > position && start < (target ?? .infinity) { target=start }
        }
        return target
    }
    private func monitor() async {
            weak var observedLiveItem: AVPlayerItem?
            var livePosition: Double?
            var correctedWindow = false
            var videoLive = false
            weak var watchedDecoder:KSMEPlayer?
            weak var previousFrame:PixelBufferProtocol?
            var healthySince:Date?
            var receivedVideo=false
            var starvationStart:TimeInterval?
            var lastStarvation:TimeInterval?
            var noPictureSince:TimeInterval?
            var triedVideoTrack=false
            var displayed=false
            var liveStart:TimeInterval?
            while !Task.isCancelled {
                session.checkDeadline()
                if let engine=session.decoder,!failed {
                    ready=engine.isReadyToPlay
                    buffering=engine.loadState != .playable
                    if Self.liveVideo(channel) {
                        if watchedDecoder !== engine {
                            watchedDecoder=engine; previousFrame=nil; receivedVideo=false; healthySince=nil
                            decoderStart=Date()
                        }
                        let suspended=session.transition || engine.playbackState == .paused
                        if suspended || scenePhase != .active { decoderStart=Date(); healthySince=nil }
                        if let frame=engine.videoOutput?.pixelBuffer, frame !== previousFrame && session.running {
                            previousFrame=frame; receivedVideo=true
                            if !liveListReady {liveListReady=true}
                            decoderStart=Date()
                            if healthySince == nil {healthySince=decoderStart}
                            if let healthySince, decoderStart.timeIntervalSince(healthySince)>=60 {retries=0}
                        } else if !session.running {healthySince=nil}
                        if !suspended && (engine.playbackState == .finished || session.decoderFailure != nil || Date().timeIntervalSince(decoderStart)>16) {
                            if !receivedVideo && Self.transport(channel) && retries==0 {
                                // A .ts suffix is not authoritative. Allow AVFoundation one try.
                                retries=1; interrupted=false; health=StreamHealth()
                                session.retry()
                                continue
                            }
                            if receivedVideo && retries<2 && !session.expired {
                                let delay=StreamHealth.delays[retries]
                                retries+=1;buffering=true
                                do {try await Task.sleep(nanoseconds:delay*1_000_000_000)} catch {break}
                                guard session.decoder === engine,!session.expired,!session.transition,
                                      engine.playbackState != .paused else {continue}
                                if session.running,let frame=engine.videoOutput?.pixelBuffer,frame !== previousFrame {
                                    retries-=1;decoderStart=Date();continue
                                }
                                session.decode(from:0)
                                continue
                            }
                            failed=true;buffering=false
                            issue=tr("Live TV: no playable video received.","Live TV: Kein abspielbares Videobild empfangen.")
                            session.stopFailedPPV(engine)
                        }
                        do {try await Task.sleep(nanoseconds:500_000_000)} catch {break}
                        continue
                    }
                    if engine.playbackState == .finished {
                        if channel.category == .series {
                            episodeEnded()
                            if leaving {return}
                        }else{
                            session.close(); report(channel.id,0,0,true);dismiss();return
                        }
                    }
                    if session.transition || session.running || engine.playbackState == .paused {decoderStart=Date()}
                    if session.running && session.position.isFinite {lastPosition=session.position}
                    if session.decoderFailure != nil || Date().timeIntervalSince(decoderStart)>16 {
                        if !triedAlternate {
                            triedAlternate=true
                            var corrected=channel.alternate
                            if corrected==nil {corrected=await resolve(channel)}
                            guard !Task.isCancelled,session.decoder === engine,!session.expired else {continue}
                            if let corrected,corrected != channel.url {
                                session.tune(corrected)
                                if lastPosition>0 {session.seekTo(lastPosition)}
                                health=StreamHealth();fallbackAttempted=false
                                continue
                            }
                        }
                        issue=tr("Decoder stalled. Check stream access or format.","Decoder angehalten. Streamzugriff oder Format prüfen.")+" "+issue
                        if let code=session.decoderFailure {
                            issue=tr("Stream could not be decoded","Stream konnte nicht dekodiert werden")+" ("+String(code)+") · "+issue
                        }
                        failed=true;engine.shutdown()
                    }
                }
                if let item=session.player.currentItem,!failed {
                    let player=session.player
                    if session.transition {
                        liveStart=nil;noPictureSince=nil;starvationStart=nil;lastStarvation=nil
                        health=StreamHealth()
                        do {try await Task.sleep(nanoseconds:500_000_000)} catch {break}
                        continue
                    }
                    let liveChannel = channel.category == .live
                    let waiting = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
                    let position = session.position
                    if liveChannel {
                        if observedLiveItem !== item {
                            observedLiveItem = item
                            noPictureSince=nil; triedVideoTrack=false; displayed=false; liveStart=nil
                            videoLive = Self.liveVideo(channel)
                            starvationStart=nil; lastStarvation=nil
                            livePosition = nil
                            correctedWindow = false
                            health = StreamHealth()
                        }
                        if videoLive && !displayed && scenePhase == .active &&
                           (waiting || item.status == .unknown) {
                            let now=ProcessInfo.processInfo.systemUptime
                            if liveStart == nil {liveStart=now}
                        } else {liveStart=nil}
                        if videoLive && !displayed {
                            let now=ProcessInfo.processInfo.systemUptime
                            if scenePhase != .active || !session.running || item.status != .readyToPlay {
                                noPictureSince=nil
                            } else if session.liveDisplay?.isReadyForDisplay == true && item.presentationSize.width>0 {
                                displayed=true
                            } else if let since=noPictureSince,now-since>=6 {
                                let video=item.tracks.filter { $0.assetTrack?.mediaType == .video }
                                if !triedVideoTrack,!video.contains(where:{$0.isEnabled}),let track=video.first {
                                    track.isEnabled=true
                                    triedVideoTrack=true
                                    noPictureSince=now
                                } else if fallbackAttempted {
                                    failed=true;buffering=false;player.pause()
                                    issue=tr("Live TV: no playable video received.","Live TV: Kein abspielbares Videobild empfangen.")
                                } else {
                                    fallbackAttempted=true; decoderStart=Date()
                                    ready=false;buffering=true;interrupted=false
                                    session.decode(from:0)
                                    continue
                                }
                            } else if noPictureSince == nil {noPictureSince=now}
                        }
                        // A playing status alone is not evidence that the media clock recovered.
                        let advanced = position.isFinite && livePosition.map { position > $0 } == true
                        if advanced {
                            if waiting { health = StreamHealth() }
                            if session.running && item.status == .readyToPlay && liveErrorItem != ObjectIdentifier(item) { interrupted = false }
                            correctedWindow = false
                        }
                        // Count separate, sustained buffer underruns only after frames were visible.
                        // A single long wait, pause or transition must not count as repeated starvation.
                        if videoLive && displayed && !fallbackAttempted && scenePhase == .active &&
                           waiting && !advanced && (item.isPlaybackBufferEmpty || player.reasonForWaitingToPlay == .toMinimizeStalls) && item.status == .readyToPlay {
                            let now=ProcessInfo.processInfo.systemUptime
                            if starvationStart == nil {starvationStart=now}
                            if let start=starvationStart,now-start>=1 {
                                if let last=lastStarvation,start>last,now-last<60 {
                                    fallbackAttempted=true; decoderStart=Date()
                                    ready=false;buffering=true;interrupted=false
                                    session.decode(from:0)
                                    continue
                                }
                                lastStarvation=now
                            }
                        } else if advanced {starvationStart=nil}
                        else if !waiting || scenePhase != .active {starvationStart=nil;lastStarvation=nil}
                        // A finite event may contain several separate seekable ranges.
                        // Resume at the next valid time, never at the end of the event.
                        // Leave transient starvation, pauses and buffered DVR material alone.
                        if waiting, !advanced, !correctedWindow, !interrupted,
                           item.status == .readyToPlay, item.isPlaybackBufferEmpty,
                           let previous = livePosition, position == previous {
                            if videoLive {
                                let ranges = item.seekableTimeRanges.map { value -> (Double,Double) in
                                    let span = value.timeRangeValue
                                    return (span.start.seconds,span.end.seconds)
                                }
                                if let target = Self.liveResume(position,ranges) {
                                    correctedWindow = true
                                    player.seek(to:CMTime(seconds:target,preferredTimescale:90000),
                                                toleranceBefore:.zero,toleranceAfter:.zero,
                                                completionHandler:{ _ in })
                                }
                            } else if previous > 0,
                                  let window = item.seekableTimeRanges.first?.timeRangeValue,
                                  window.start.seconds.isFinite, window.start.seconds > position,
                                  window.duration.seconds.isFinite, window.duration.seconds > 0 {
                                correctedWindow = true
                                player.seek(to: .positiveInfinity, completionHandler: { _ in })
                            }
                        }
                        if position.isFinite { livePosition = position }
                    }
                    let snapshot=health.update(now:ProcessInfo.processInfo.systemUptime,position:session.position,
                        playing:session.running,waitingForData:waiting || item.status == .unknown || (liveChannel && session.running))
                    if snapshot.stable && retries>0 {retries=0}
                    let liveTimeout=liveChannel && videoLive && liveStart.map { ProcessInfo.processInfo.systemUptime-$0 >= 16 } == true
                    let stalled=snapshot.stalled || liveTimeout
                    if item.status == .failed || interrupted || stalled {
                        let failure=item.error as NSError?
                        let nested=(failure?.userInfo[NSUnderlyingErrorKey] as? NSError)?.code
                        let http=item.errorLog()?.events.last?.errorStatusCode ?? 0
                        let unsupported=[-11828,-11829,-11833,-11838].contains(failure?.code ?? 0) || nested == -12938 || failure?.code == -12938
                        if liveChannel && videoLive && !fallbackAttempted && !(400...599).contains(http) &&
                           (unsupported || stalled || Self.liveDecoderError(failure,liveErrorItem == ObjectIdentifier(item) ? liveEndError:nil,http)) {
                            fallbackAttempted=true; decoderStart=Date()
                            ready=false;buffering=true;interrupted=false
                            session.decode(from:0)
                            continue
                        }
                        let episode=channel.category == .series
                        let candidate=episode ? ((item.asset as? AVURLAsset)?.url ?? channel.url) : channel.url
                        let legacy=["mkv","webm","flv","wmv","avi","mpg","mpeg","ts"].contains(candidate.pathExtension.lowercased())
                        let episodeFormat=episode && (nested == -12847 || failure?.code == -12847) && !(400...599).contains(http)
                        if channel.category != .live && !fallbackAttempted && (unsupported || legacy || stalled || http == 416 || episodeFormat) && ![401,403,404].contains(http) {
                            fallbackAttempted=true
                            issue="AVPlayer "+String(nested ?? failure?.code ?? http)
                            if episode && http>0 { issue+=" · HTTP "+String(http) }
                            decoderStart=Date();ready=false;buffering=true;interrupted=false
                            session.decode(from:lastPosition)
                            continue
                        }
                        if !triedAlternate,channel.category != .live {
                            triedAlternate=true
                            var alternative=channel.alternate
                            if alternative==nil { alternative=await resolve(channel) }
                            guard !Task.isCancelled,player.currentItem === item,!session.expired else {continue}
                            if let url=alternative,url != channel.url {
                                interrupted=false; health=StreamHealth(); session.tune(url)
                                if lastPosition>0 { await player.seek(to:CMTime(seconds:lastPosition,preferredTimescale:600)) }
                                continue
                            }
                        }
                        let error=item.error as NSError?
                        let code=(error?.userInfo[NSUnderlyingErrorKey] as? NSError)?.code ?? error?.code
                        let status=item.errorLog()?.events.last?.errorStatusCode ?? 0
                        if stalled || code == NSURLErrorTimedOut { issue=tr("Stream timed out.","Zeitüberschreitung beim Stream.") }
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
                        if liveChannel && videoLive && [404,410].contains(status) {
                            issue=tr("Live TV currently unavailable.","Live TV derzeit nicht verfügbar.")+" (HTTP "+String(status)+")"
                        }
                        if !(liveChannel && videoLive && (status==410 || retries>=2)) && !episodeFormat && retries<StreamHealth.delays.count && ![401,403,404,415].contains(status) && ![-11828,-11833].contains(error?.code ?? 0) {
                            let delay=StreamHealth.delays[retries]
                            PlaybackSession.log.notice("Retry after \(delay,privacy:.public)s HTTP \(status,privacy:.public) AV \(code ?? 0,privacy:.public)")
                            retries+=1
                            health=StreamHealth()
                            ready=false;buffering=true
                            let beforeRetry=session.position
                            do { try await Task.sleep(nanoseconds:delay*1_000_000_000) } catch { break }
                            if !session.expired && player.currentItem === item {
                                // A short recovery or PiP handoff can finish during backoff.
                                if channel.category == .live && liveErrorItem != ObjectIdentifier(item) && item.status == .readyToPlay &&
                                    beforeRetry.isFinite && session.position > beforeRetry {
                                    interrupted=false
                                    retries=max(0,retries-1)
                                    continue
                                }
                                if session.transition || (item.status == .readyToPlay && !interrupted && player.timeControlStatus != .waitingToPlayAtSpecifiedRate && !(liveChannel && stalled && session.running)) {
                                    retries=max(0,retries-1);continue
                                }
                                interrupted=false;primed=false
                                health=StreamHealth(); session.retry(from:lastPosition)
                            }
                        } else {
                            failed=true
                            if liveChannel && videoLive {
                                buffering=false
                                player.pause()
                            }
                        }
                    } else {
                        ready=item.status == .readyToPlay
                        buffering=player.timeControlStatus == .waitingToPlayAtSpecifiedRate
                        let p=player.currentTime().seconds
                        if ready && p.isFinite {
                            if channel.category != .live && p>0 { lastPosition=p }
                            if channel.category != .live && !primed && buffering && player.reasonForWaitingToPlay == .toMinimizeStalls &&
                                item.loadedTimeRanges.contains(where: {
                                    let r=$0.timeRangeValue
                                    return r.start.seconds<=p && r.end.seconds-p>=2.5
                                }) {
                                primed=true
                                player.playImmediately(atRate:player.defaultRate)
                            }
                            if player.timeControlStatus == .playing {
                                primed=true
                                // Let the live stream start before the visible rows request logos and EPG.
                                if channel.category == .live && !liveListReady {liveListReady=true}
                                if stations.isEmpty && item.preferredForwardBufferDuration != 0 {item.preferredForwardBufferDuration=0}
                            }
                        }
                    }
                }
                do { try await Task.sleep(nanoseconds:500_000_000) } catch { break }
            }
    }
}
