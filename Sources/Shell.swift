import SwiftUI
import WebKit
import UserNotifications
import Combine
import UniformTypeIdentifiers

private extension WKWebView {
    @MainActor func invoke(_ script:String,arguments:[String:Any]) async throws -> Any {
        try await withCheckedThrowingContinuation { continuation in
            callAsyncJavaScript(script,arguments:arguments,in:nil,in:.page) { result in
                continuation.resume(with:result)
            }
        }
    }
}

struct Shell: View {
    @EnvironmentObject var store: LibraryStore
    @State private var inlineLibrary: (url:URL,top:CGFloat,bottom:CGFloat)?
    @State private var audioLibrary: AudioLibrary?
    @State private var guide = false
    @State private var importing = false
    @State private var previews: [Channel] = []
    @State private var playing: Channel?
    @State private var detent: PresentationDetent = .large
    @State private var playerTitle=""
    @State private var favouriteIDs:[String]=[]
    @State private var playerStations:[Channel]=[]
    @State private var autoPlay=true
    @State private var nextFull=false
    @State private var nextDeadline:Date?
    @State private var pendingEpisode:String?
    @State private var uiAccent=playerAccent
    @State private var programmeCache=ProgrammeCache()
    @State private var languages=TrackPreferences()
    @State private var hasNext = false
    @State private var resume = 0.0
    @State private var german = false
    @State private var classic = false
    @State private var web = WKWebView(frame:.zero)
    private func stationsForPresentation(_ item:Channel)->[Channel] {
        guard item.category == .live,store.channel(item.id)?.category == .live else {return []}
        if playerStations.contains(where:{$0.id == item.id}) {return playerStations}
        return store.channels.filter {$0.category == .live}
    }
    var body: some View {
        VStack(spacing:0) {
        if !previews.isEmpty {
            LiveGrid(channels:previews,expand:{ item in
                previews = []
                web.callAsyncJavaScript("window.expand(id)",arguments:["id":item.id],in:nil,in:.page,completionHandler:nil)
            },close:{ previews = [] })
            .frame(maxHeight:UIScreen.main.bounds.height*0.36)
        }
        Browser(web:web, store:store) { command in
            let value = command["value"] as? String ?? ""
            switch command["op"] as? String {
            case "radio": CentreRadio.shared.tune(value,web:web)
            case "radioTimer": CentreRadio.shared.timer(Int(value) ?? 0)
            case "inlineLibrary":
                if let url=URL(string:value),AudioLibrary.allowed(url),url.path != "/youtube",
                   let t=command["top"] as? Double,let b=command["bottom"] as? Double,t>=0,b<=1,t<b {
                    inlineLibrary=(url,CGFloat(t),CGFloat(b))
                } else { inlineLibrary=nil }
            case "audioLibrary": if let url=URL(string:value), AudioLibrary.allowed(url) { audioLibrary=AudioLibrary(url:url) }
            case "mediaLink": if let url=URL(string:value), url.scheme=="https" { UIApplication.shared.open(url) }
            case "accent": UserDefaults.standard.set(value,forKey:"accent")
            case "cancelSleep": SleepClock.shared.set(nil)
            case "file": guide = false; importing = true
            case "guide": guide = true; importing = true
            case "remind":
                guard let ms = command["time"] as? Double else { return }
                Task {
                    let center = UNUserNotificationCenter.current()
                    guard (try? await center.requestAuthorization(options:[.alert,.sound])) == true else { return }
                    let message = UNMutableNotificationContent()
                    message.title = "MancStream"
                    message.body = value
                    message.sound = .default
                    let delay = max(1,ms/1000-Date().timeIntervalSince1970)
                    let trigger = UNTimeIntervalNotificationTrigger(timeInterval:delay,repeats:false)
                    try? await center.add(UNNotificationRequest(identifier:value,content:message,trigger:trigger))
                }
            case "classic": classic = true
            case "preset": store.savePreset(command)
            case "add":
                guard let kind = Source.Kind(rawValue:command["kind"] as? String ?? ""),
                      kind != .file, Playlist.webURL(value)?.scheme == "https" else { return }
                store.add(Source(name:command["name"] as? String ?? "Playlist",kind:kind,address:value,
                                 username:command["user"] as? String ?? "",password:command["pass"] as? String ?? ""))
            case "open","delete","update":
                if let source = store.sources.first(where: { $0.id.uuidString == value }) {
                    if command["op"] as? String == "delete" { store.delete(source) }
                    else { store.open(source,forceRefresh:command["op"] as? String == "update") }
                }
            case "episodes": store.expandSeries(value)
            case "preview":
                let ids = (command["ids"] as? [String] ?? []).prefix(4)
                previews = ids.compactMap { id in store.channels.first { $0.id == id && $0.category == .live } }
            case "extra":
                guard let original = store.channels.first(where: { $0.id == value }) else { return }
                let start = command["start"] as? Int
                let template = original.meta[start == nil ? "trailer" : "catchup-source"] ?? ""
                let expanded = template.replacingOccurrences(of:"{utc}",with:String(start ?? 0))
                    .replacingOccurrences(of:"{duration}",with:String(command["duration"] as? Int ?? 0))
                guard let url = Playlist.webURL(expanded),url.scheme == "https" else { return }
                german = command["de"] as? Bool ?? false
                playerTitle="";playerStations=[]
                previews = []; resume = 0; hasNext = false
                playing = Channel(name:original.name,group:original.group,url:url,logo:nil)
            case "play":
                detent = .large
                previews = []
                autoPlay=command["autoPlay"] as? Bool ?? true
                if let hex=command["uiAccent"] as? String,let n=Int(hex.trimmingCharacters(in:CharacterSet(charactersIn:"#")),radix:16) {
                    uiAccent=Color(red:Double(n>>16)/255,green:Double((n>>8)&255)/255,blue:Double(n&255)/255)
                }
                if pendingEpisode == nil {nextFull=false;languages=TrackPreferences()}
                else {
                    pendingEpisode=nil
                    if let until=nextDeadline,until<=Date(){return}
                }
                hasNext = command["next"] as? Bool ?? false
                resume = command["position"] as? Double ?? 0
                german = command["de"] as? Bool ?? false
                let began=Date()
                guard let target=store.channel(value),target.meta["seriesID"]==nil else { return }
                Timings.record("resolve",began)
                playerTitle=command["title"] as? String ?? ""
                favouriteIDs=command["favourites"] as? [String] ?? []
                playerStations=target.category == .live ? store.channels.filter { $0.category == .live } : []
                var resolved=target
                // A cached episode direct link can expire. Resolve it only on failure.
                if target.meta["parentID"] != nil,store.selected?.kind == .provider {
                    resolved.alternate=nil
                }
                playing=resolved
            case "seek":
                if let p = command["seconds"] as? Double {
                    NotificationCenter.default.post(name:Notification.Name("MancSeek"),object:p)
                }
            case "sync": NotificationCenter.default.post(name:Notification.Name("MancSync"),object:value)
            case "save": UserDefaults.standard.set(value,forKey:"v2.library")
            case "clear":
                CatalogCache.clear()
                try? FileManager.default.removeItem(at:Posters.directory)
                URLCache.shared.removeAllCachedResponses()
                web.configuration.websiteDataStore.removeData(ofTypes:[WKWebsiteDataTypeDiskCache,WKWebsiteDataTypeMemoryCache],modifiedSince:.distantPast,completionHandler:{})
            default: break
            }
        }
        .overlay {
            if let panel=inlineLibrary {
                GeometryReader { bounds in
                    AudioPortal(url:panel.url).id(panel.url)
                        .frame(width:bounds.size.width,height:bounds.size.height*(panel.bottom-panel.top))
                        .offset(y:bounds.size.height*panel.top)
                }
            }
        }
        }
        .fileImporter(isPresented:$importing,allowedContentTypes:[.data]) {
            guard let file = try? $0.get() else { return }
            if !guide { store.importFile(file); return }
            let access = file.startAccessingSecurityScopedResource()
            defer { if access { file.stopAccessingSecurityScopedResource() } }
            guard let size = try? file.resourceValues(forKeys:[.fileSizeKey]).fileSize,
                  size <= 50000000,let xml = try? String(contentsOf:file,encoding:.utf8) else { return }
            web.callAsyncJavaScript("window.importGuide(xml)",arguments:["xml":xml],in:nil,in:.page,completionHandler:nil)
        }
        .onReceive(NotificationCenter.default.publisher(for:Notification.Name("SleepChange"))) { note in
            let until=(note.object as? Date)?.timeIntervalSince1970 ?? 0
            web.evaluateJavaScript("window.sleepChange(\(until*1000))",completionHandler:nil)
        }
        .fullScreenCover(item:$playing,onDismiss:{
            web.evaluateJavaScript("window.playbackClosed()",completionHandler:nil)
            if let id=pendingEpisode {
                if let until=nextDeadline,until<=Date(){pendingEpisode=nil;return}
                web.callAsyncJavaScript("window.nextEpisode(id)",arguments:["id":id],in:nil,in:.page,completionHandler:nil)
            }
        }) { item in
            PlayerScreen(channel:item,stations:stationsForPresentation(item),resolve:{ channel in
                guard let source=store.selected,source.kind == .provider else {return nil}
                let client=try? Xtream(source)
                if let parentID=channel.meta["parentID"] {
                    let cached=store.channel(channel.id)?.alternate
                    guard let parent=store.channel(parentID),
                          let rows=try? await client?.episodes(parent,recovering:channel) else { return cached }
                    return Xtream.episodeAddress(channel,parent:parent,rows:rows,cached:cached)
                }
                return try? await client?.recovery(channel)
            },favourites:favouriteIDs,measure:{ id,elapsed in
                web.callAsyncJavaScript("window.listened(id,elapsed,stamp)",arguments:["id":id,"elapsed":elapsed,"stamp":Date().timeIntervalSince1970*1000],in:nil,in:.page,completionHandler:nil)
            },title:playerTitle,tuned:{ id in
                let result = try? await web.invoke("return window.tuned(id)",arguments:["id":id])
                return result as? String ?? ""
            },resume:resume,german:german,hasNext:hasNext,autoPlay:autoPlay,initialFull:nextFull,accent:uiAccent,languages:languages,
            guide:{ station in
                await programmeCache.load(station,source:store.selected){
                    let data=try? await web.invoke("return window.liveGuide(id)",arguments:["id":station.id])
                    return (data as? [Xtream.Row] ?? []).compactMap{LiveProgramme($0,xml:true)}
                }
            },mark:{ id,flag in
                web.callAsyncJavaScript("window.liveFavourite(id,flag)",arguments:["id":id,"flag":flag],in:nil,in:.page,completionHandler:nil)
            },advance:{ full in
                nextFull=full
                nextDeadline=SleepClock.shared.deadline
                pendingEpisode=item.id
            },sample:{ p,running in
                web.callAsyncJavaScript("window.sample(p,running)",arguments:["p":p,"running":running],in:nil,in:.page,completionHandler:nil)
            }) { currentID,position,duration,ended in
                web.callAsyncJavaScript("window.progress(id,p,d,end)",arguments:["id":currentID,"p":position,"d":duration,"end":ended],in:nil,in:.page,completionHandler:nil)
            }
            .interactiveDismissDisabled()
        }
        .fullScreenCover(item:$audioLibrary) { library in library }
        .sheet(isPresented:$classic) { MainView().environmentObject(store) }
    }
}

struct Browser: UIViewRepresentable {
    let web: WKWebView
    let store: LibraryStore
    let action: ([String:Any]) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context:Context) -> WKWebView {
        web.navigationDelegate = context.coordinator
        web.scrollView.pinchGestureRecognizer?.isEnabled=false
        web.scrollView.alwaysBounceHorizontal=false
        web.configuration.userContentController.add(context.coordinator,name:"native")
        if let file = Bundle.main.url(forResource:"WatchTogether",withExtension:"js"),
           let script = try? String(contentsOf:file,encoding:.utf8) {
            web.configuration.userContentController.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
        }
        let folder = Bundle.main.resourceURL!.appendingPathComponent("Web")
        web.loadFileURL(folder.appendingPathComponent("index.html"),allowingReadAccessTo:folder)
        return web
    }
    func updateUIView(_ uiView:WKWebView,context:Context) {}
    static func dismantleUIView(_ uiView:WKWebView, coordinator:Coordinator) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName:"native")
    }
    @MainActor final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        let parent: Browser
        let contentUpdates=ContentUpdates()
        var token: AnyCancellable?
        init(_ parent:Browser) { self.parent = parent }
        func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
            decisionHandler(action.request.url?.isFileURL == true && action.request.url?.lastPathComponent == "index.html" ? .allow : .cancel)
        }
        func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
            guard message.frameInfo.isMainFrame, let cmd = message.body as? [String:Any] else { return }
            if cmd["op"] as? String == "content240",let key=cmd["value"] as? String,let n=cmd["ticket"] as? Int {
                Task {
                    let result=(try? await contentUpdates.read(key)) ?? ""
                    parent.web.callAsyncJavaScript("window.contentReply(n,result)",arguments:["n":n,"result":result],in:nil,in:.page,completionHandler:nil)
                }
                return
            }
            if cmd["op"] as? String == "watchRestore" {
                let invite = UserDefaults.standard.string(forKey:"watch.host.v1") ?? ""
                parent.web.callAsyncJavaScript("window.restoreWatch(invite)",arguments:["invite":invite],in:nil,in:.page,completionHandler:nil)
            } else if cmd["op"] as? String == "watchSave",let value=cmd["value"] as? String,value.utf8.count < 8192 {
                UserDefaults.standard.set(value,forKey:"watch.host.v1")
            } else if cmd["op"] as? String == "ready" {
                let store = parent.store
                token = store.objectWillChange.debounce(for:.milliseconds(100),scheduler:RunLoop.main).sink { [weak self] _ in self?.sendLibrary() }
                parent.web.callAsyncJavaScript("window.boot(data)",arguments:["data":UserDefaults.standard.string(forKey:"v2.library") ?? "{}"],in:nil,in:.page,completionHandler:nil)
                SleepClock.shared.set(SleepClock.shared.deadline)
                store.restoreSelection()
                sendLibrary()
            } else if cmd["op"] as? String == "poster",let id=cmd["value"] as? String,
                      let key=cmd["key"] as? String,let source=parent.store.selected,
                      let item=parent.store.channel(id) {
                let title=cmd["title"] as? String ?? ""
                let year=cmd["year"] as? String ?? ""
                Task {
                    let bytes=await Posters.load(item,source:source,title:title,year:year)
                    parent.web.callAsyncJavaScript("window.posterResult(key,bytes)",arguments:["key":key,"bytes":bytes],in:nil,in:.page,completionHandler:nil)
                }
            } else if cmd["op"] as? String == "artwork",let key=cmd["value"] as? String,let title=cmd["title"] as? String {
                Task {
                    let rows=await Artwork.lookup(title,series:cmd["series"] as? Bool ?? false,de:cmd["de"] as? Bool ?? false)
                    parent.web.callAsyncJavaScript("window.coverResult(key,rows)",arguments:["key":key,"rows":rows],in:nil,in:.page,completionHandler:nil)
                }
            } else if cmd["op"] as? String == "check",let source=parent.store.selected {
                if source.kind == .provider {
                    Task {
                        var status="ok"
                        do { try await Xtream(source).authenticate() }
                        catch { status=XCFailure.reason(error) }
                        parent.web.callAsyncJavaScript("window.connectionResult(id,status)",arguments:["id":source.id.uuidString,"status":status],in:nil,in:.page,completionHandler:nil)
                    }
                } else { parent.store.open(source,forceRefresh:true) }
            } else { parent.action(cmd) }
        }
        private var launch:Date?=Date()
        var delivery:Task<Void,Never>?
        func sendLibrary() {
            delivery?.cancel()
            let store = parent.store
            let selected = store.selected?.id.uuidString ?? ""
            let summaries = store.sources.map { source in
                ["id":source.id.uuidString,"name":source.name,"kind":source.kind.rawValue,
                 "address":LibraryStore.presetIDs.contains(source.id.uuidString) ? source.address : ""]
            }
            let parentID=store.phase == "get_series_info" ? store.expandedParent : ""
            let state:[String:Any] = ["parent":parentID,"sources":summaries,"selected":selected,"loading":store.loading,
                "error":store.error != nil,"reason":store.providerError,"stage":store.phase,
                "warning":store.providerWarning,"account":store.account]
            let channels=parentID.isEmpty ? store.channels : store.channels.filter{$0.meta["parentID"]==parentID}
            let favorites=store.favorites
            let web=parent.web
            delivery=Task {
                do {
                    _ = try await web.invoke("window.startBatch(data)",arguments:["data":state])
                    if store.loading || store.error != nil { return }
                    for start in stride(from:0,to:channels.count,by:750) {
                        try Task.checkCancellation()
                        let rows=channels[start..<min(start+750,channels.count)].enumerated().map { offset,item -> [String:Any] in
                            if parentID.isEmpty { store.remember(item,at:start+offset) }
                            let id=item.id
                            let kind=item.category == .series ? "series" : item.category == .movies ? "movies" : "live"
                            return ["id":id,"name":item.name,"group":item.group,"logo":item.logo?.absoluteString ?? "",
                                    "kind":kind,"fav":favorites.contains(id),"meta":item.meta]
                        }
                        _ = try await web.invoke("window.appendBatch(rows)",arguments:["rows":rows])
                    }
                    try Task.checkCancellation()
                    _ = try await web.invoke("window.endBatch()",arguments:[:])
                    if let launch {Timings.record("startup",launch);self.launch=nil}
                } catch {
                    if !Task.isCancelled {
                        _ = try? await web.evaluateJavaScript("window.batchFailure()")
                    }
                }
            }
        }
    }
}
