import SwiftUI
import WebKit
import UserNotifications
import Combine
import UniformTypeIdentifiers

struct Shell: View {
    @EnvironmentObject var store: LibraryStore
    @State private var guide = false
    @State private var importing = false
    @State private var previews: [Channel] = []
    @State private var playing: Channel?
    @State private var resume = 0.0
    @State private var german = false
    @State private var classic = false
    @State private var web = WKWebView(frame:.zero)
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
            case "preview":
                let ids = (command["ids"] as? [String] ?? []).prefix(4)
                previews = ids.compactMap { id in store.channels.first { $0.id == id && $0.category == .live } }
            case "play":
                previews = []
                resume = command["position"] as? Double ?? 0
                german = command["de"] as? Bool ?? false
                playing = store.channels.first { $0.id == value }
            case "sync": NotificationCenter.default.post(name:Notification.Name("MancSync"),object:value)
            case "save": UserDefaults.standard.set(value,forKey:"v2.library")
            case "clear": URLCache.shared.removeAllCachedResponses()
            default: break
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
        .fullScreenCover(item:$playing) { item in
            PlayerScreen(channel:item,resume:resume,german:german,swipe:{ delta in
                DispatchQueue.main.asyncAfter(deadline:.now()+0.5) {
                    web.callAsyncJavaScript("window.swipe(id,delta)",arguments:["id":item.id,"delta":delta],in:nil,in:.page,completionHandler:nil)
                }
            },sample:{ p,running in
                web.callAsyncJavaScript("window.sample(p,running)",arguments:["p":p,"running":running],in:nil,in:.page,completionHandler:nil)
            }) { position,duration,ended in
                web.callAsyncJavaScript("window.progress(id,p,d,end)",arguments:["id":item.id,"p":position,"d":duration,"end":ended],in:nil,in:.page,completionHandler:nil)
            }
        }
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
        web.configuration.userContentController.add(context.coordinator,name:"native")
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
        var token: AnyCancellable?
        init(_ parent:Browser) { self.parent = parent }
        func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
            decisionHandler(action.request.url?.isFileURL == true && action.request.url?.lastPathComponent == "index.html" ? .allow : .cancel)
        }
        func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
            guard message.frameInfo.isMainFrame, let cmd = message.body as? [String:Any] else { return }
            if cmd["op"] as? String == "ready" {
                let store = parent.store
                token = store.objectWillChange.debounce(for:.milliseconds(100),scheduler:RunLoop.main).sink { [weak self] _ in self?.sendLibrary() }
                parent.web.callAsyncJavaScript("window.boot(data)",arguments:["data":UserDefaults.standard.string(forKey:"v2.library") ?? "{}"],in:nil,in:.page,completionHandler:nil)
                store.restoreSelection()
                sendLibrary()
            } else { parent.action(cmd) }
        }
        func sendLibrary() {
            let store = parent.store
            let entries = store.channels.map { item -> [String:Any] in
                ["id":item.id,"name":item.name,"group":item.group,"logo":item.logo?.absoluteString ?? "",
                 "kind":item.category == .series ? "series" : item.category == .movies ? "movies" : "live",
                 "fav":store.favorites.contains(item.id),"meta":item.meta]
            }
            let data:[String:Any] = ["sources":store.sources.map { ["id":$0.id.uuidString,"name":$0.name] },
                "selected":store.selected?.id.uuidString ?? "", "loading":store.loading,"error":store.error != nil,"items":entries]
            parent.web.callAsyncJavaScript("window.library(data)",arguments:["data":data],in:nil,in:.page,completionHandler:nil)
        }
    }
}
