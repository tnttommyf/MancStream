import SwiftUI
import AVKit
import UniformTypeIdentifiers
import Combine

private let aqua = Color(red:0.18,green:0.87,blue:0.83)
private let night = Color(red:0.035,green:0.055,blue:0.09)
private let panel = Color(red:0.085,green:0.12,blue:0.18)

@main struct MancStreamApp: App {
    @StateObject private var store = LibraryStore()
    var body: some Scene {
        WindowGroup { MainView().environmentObject(store).preferredColorScheme(.dark).tint(aqua) }
    }
}

struct MainView: View {
    @EnvironmentObject var store: LibraryStore
    @State private var tab = 0
    @State private var category: Category = .live
    @State private var group = "Alle"
    @State private var search = ""
    @State private var adding = false
    @State private var importing = false
    @State private var playing: Channel?
    @State private var deleting: Source?
    @State private var started = false
    var items: [Channel] {
        let list = tab == 1 ? store.channels.filter { store.favorites.contains($0.id) } : store.channels.filter { $0.category == category && (group == "Alle" || $0.group == group) }
        return search.isEmpty ? list : list.filter { $0.name.localizedCaseInsensitiveContains(search) || $0.group.localizedCaseInsensitiveContains(search) }
    }
    var groups: [String] {
        ["Alle"] + Set(store.channels.filter{$0.category == category}.map(\.group)).sorted()
    }
    var body: some View {
        TabView(selection:$tab) {
            NavigationStack { browse }.tabItem { Label("Entdecken",systemImage:"tv") }.tag(0)
            NavigationStack { favoritesView }.tabItem { Label("Favoriten",systemImage:"heart") }.tag(1)
            NavigationStack { sourcesView }.tabItem { Label("Quellen",systemImage:"square.stack") }.tag(2)
        }
        .onChange(of:tab) { _,_ in search = "" }
        .onChange(of:store.selected?.id) { _,_ in group = "Alle"; search = "" }
        .sheet(isPresented:$adding) {
            AddSourceView { source in store.add(source); tab = 0; category = .live }
        }
        .fileImporter(isPresented:$importing,allowedContentTypes:[.data],allowsMultipleSelection:false) { result in
            if case .success(let files) = result, let file = files.first { store.importFile(file); tab=0 }
        }
        .fullScreenCover(item:$playing) { channel in PlayerScreen(channel:channel) }
        .task {
            if !started { started = true; if let first = store.sources.first { store.open(first) } }
        }
        .alert("Hinweis",isPresented:Binding(get:{store.error != nil},set:{if !$0 { store.error=nil }})) {
            Button("OK",role:.cancel) { store.error=nil }
        } message: { Text(store.error ?? "") }
        .alert("Quelle entfernen?",isPresented:Binding(get:{deleting != nil},set:{if !$0 { deleting=nil }})) {
            Button("Entfernen",role:.destructive) { if let source=deleting { store.delete(source) }; deleting=nil }
            Button("Abbrechen",role:.cancel) { deleting=nil }
        } message: { Text("Die gespeicherten Zugangsdaten dieser Quelle werden von diesem Gerät entfernt.") }
    }
    var masthead: some View {
        HStack {
            HStack(spacing:10) {
                Image(systemName:"play.tv.fill").font(.system(size:26,weight:.semibold)).foregroundStyle(aqua)
                Text("MANC").font(.system(size:25,weight:.black,design:.rounded)) +
                Text("STREAM").font(.system(size:25,weight:.black,design:.rounded)).foregroundColor(aqua)
            }
            Spacer()
            Button { adding=true } label: { Image(systemName:"plus").font(.system(size:19,weight:.semibold)).padding(12).background(panel,in:Circle()) }.accessibilityLabel("Quelle hinzufügen")
        }
    }
    var browse: some View {
        ScrollView {
            VStack(alignment:.leading,spacing:22) {
                masthead
                if let source=store.selected {
                    HStack {
                        VStack(alignment:.leading,spacing:5) {
                            Text("DEINE QUELLE").font(.caption2.weight(.bold)).foregroundStyle(aqua).tracking(2)
                            Text(source.name).font(.title2.bold()).lineLimit(1)
                            Text(store.loading ? "Playlist wird geladen …" : "\(store.channels.count) Streams").font(.subheadline).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button { store.open(source) } label: { Image(systemName:"arrow.clockwise").padding(13).background(.white.opacity(0.06),in:Circle()) }.accessibilityLabel("Playlist aktualisieren").disabled(store.loading)
                    }.padding(18).background(panel,in:RoundedRectangle(cornerRadius:20))
                    HStack(spacing:10) {
                        ForEach(Category.allCases,id:\.self) { cat in
                            Button {
                                withAnimation(.easeInOut(duration:0.18)) { category=cat; group="Alle"; search="" }
                            } label: {
                                VStack(alignment:.leading,spacing:10) {
                                    Image(systemName:cat.icon).font(.title2)
                                    Text(cat.rawValue).font(.subheadline.weight(.semibold))
                                    Text("\(store.channels.filter{$0.category==cat}.count)").font(.caption).opacity(0.7)
                                }.frame(maxWidth:.infinity,alignment:.leading).padding(14).foregroundStyle(category==cat ? night : Color.white).background(category==cat ? aqua : panel,in:RoundedRectangle(cornerRadius:16))
                            }.buttonStyle(.plain)
                        }
                    }
                    searchBar
                    if groups.count > 1 {
                        ScrollView(.horizontal,showsIndicators:false) {
                            HStack {
                                ForEach(groups,id:\.self) { g in
                                    Button { group=g } label: {
                                        Text(g).font(.caption.weight(.medium)).padding(.horizontal,14).padding(.vertical,9)
                                            .background(group==g ? aqua.opacity(0.20) : panel,in:Capsule())
                                            .foregroundStyle(group==g ? aqua : .secondary)
                                    }.buttonStyle(.plain)
                                }
                            }
                        }
                    }
                    if store.loading { ProgressView("Sender werden geladen …").frame(maxWidth:.infinity).padding(35) }
                    else { channelList }
                } else {
                    VStack(alignment:.leading,spacing:18) {
                        Image(systemName:"play.rectangle.fill").font(.system(size:46)).foregroundStyle(aqua)
                        Text("Dein Fernsehen.\nDeine Auswahl.").font(.system(size:35,weight:.bold,design:.rounded))
                        Text("Verbinde eine M3U-Playlist oder deinen kompatiblen IPTV-Anbieter.").font(.subheadline).foregroundStyle(.secondary)
                        Button { adding=true } label: {
                            Label("Playlist verbinden",systemImage:"plus.circle.fill").fontWeight(.semibold).frame(maxWidth:.infinity).padding(15).background(aqua,in:RoundedRectangle(cornerRadius:14)).foregroundStyle(night)
                        }.buttonStyle(.plain)
                        Button { importing=true } label: { Label("M3U-Datei importieren",systemImage:"folder").frame(maxWidth:.infinity).padding(14).background(.white.opacity(0.07),in:RoundedRectangle(cornerRadius:14)) }
                    }.frame(maxWidth:.infinity,alignment:.leading).padding(24).background(LinearGradient(colors:[panel,Color(red:0.045,green:0.18,blue:0.22)],startPoint:.topLeading,endPoint:.bottomTrailing),in:RoundedRectangle(cornerRadius:25))
                    Label("Nur eigene oder rechtmäßig freigegebene Streams. MancStream liefert selbst keine Inhalte.",systemImage:"lock.shield").font(.footnote).foregroundStyle(.secondary)
                }
            }.padding(20)
        }.background(night).toolbar(.hidden,for:.navigationBar)
    }
    var searchBar: some View {
        HStack {
            Image(systemName:"magnifyingglass").foregroundStyle(.secondary)
            TextField("Sender, Filme oder Serien suchen",text:$search).autocorrectionDisabled()
            if !search.isEmpty { Button { search="" } label: { Image(systemName:"xmark.circle.fill").foregroundStyle(.secondary) } }
        }.padding(14).background(panel,in:RoundedRectangle(cornerRadius:13))
    }
    var channelList: some View {
        Group {
            if items.isEmpty {
                ContentUnavailableView("Keine Streams gefunden",systemImage:"tv.slash",description:Text(search.isEmpty ? "Wähle eine andere Kategorie oder aktualisiere die Quelle." : "Versuche einen anderen Suchbegriff."))
            } else {
                LazyVStack(spacing:9) {
                    ForEach(items) { channel in
                        HStack(spacing:12) {
                            Button { playing=channel } label: {
                                HStack(spacing:12) {
                                    ZStack {
                                        RoundedRectangle(cornerRadius:12).fill(aqua.opacity(0.10)).frame(width:52,height:52)
                                        Image(systemName:channel.category.icon).foregroundStyle(aqua).font(.title3)
                                    }
                                    VStack(alignment:.leading,spacing:4) {
                                        Text(channel.name).font(.subheadline.weight(.semibold)).foregroundStyle(.white).lineLimit(2)
                                        Text(channel.group).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                                    }
                                    Spacer()
                                    Image(systemName:"play.circle.fill").font(.title2).foregroundStyle(aqua)
                                }.contentShape(Rectangle())
                            }.buttonStyle(.plain)
                            Button { store.toggle(channel) } label: { Image(systemName:store.favorites.contains(channel.id) ? "heart.fill" : "heart").font(.title3).foregroundStyle(store.favorites.contains(channel.id) ? .pink : .secondary).padding(4) }.buttonStyle(.plain).accessibilityLabel("Favorit umschalten")
                        }.padding(12).background(panel,in:RoundedRectangle(cornerRadius:15))
                    }
                }
            }
        }
    }
    var favoritesView: some View {
        ScrollView { VStack(alignment:.leading,spacing:18) {
            Text("Favoriten").font(.largeTitle.bold())
            Text("Deine Lieblingsstreams aus der aktiven Quelle.").font(.subheadline).foregroundStyle(.secondary)
            searchBar
            channelList
        }.padding(20) }.background(night).toolbar(.hidden,for:.navigationBar)
    }
    var sourcesView: some View {
        ScrollView { VStack(alignment:.leading,spacing:18) {
            Text("Meine Quellen").font(.largeTitle.bold())
            Button { adding=true } label: { Label("Quelle hinzufügen",systemImage:"plus.circle.fill").fontWeight(.semibold).frame(maxWidth:.infinity).padding(15).background(aqua,in:RoundedRectangle(cornerRadius:14)).foregroundStyle(night) }
            Button { importing=true } label: { Label("M3U-Datei importieren",systemImage:"folder").frame(maxWidth:.infinity).padding(15).background(panel,in:RoundedRectangle(cornerRadius:14)) }
            ForEach(store.sources) { source in
                HStack {
                    Button { store.open(source); tab=0 } label: {
                        HStack {
                            Image(systemName:store.selected?.id==source.id ? "checkmark.circle.fill" : "square.stack").foregroundStyle(aqua)
                            VStack(alignment:.leading,spacing:5) {
                                Text(source.name).font(.headline).foregroundStyle(.white)
                                Text(source.kind == .provider ? "Anbieter-Zugang" : source.kind == .file ? "M3U-Datei" : source.kind == .direct ? "Direkter Stream" : "M3U-Link").font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                        }
                    }.buttonStyle(.plain)
                    Button(role:.destructive) { deleting=source } label: { Image(systemName:"trash").foregroundStyle(.red).padding(8) }
                }.padding(15).background(panel,in:RoundedRectangle(cornerRadius:15))
            }
            Label("Anbieter-Zugangsdaten bleiben im Schlüsselbund auf diesem Gerät. Sie werden nur für den Zugriff auf deine Quelle verwendet.",systemImage:"lock.fill").font(.footnote).foregroundStyle(.secondary)
        }.padding(20) }.background(night).toolbar(.hidden,for:.navigationBar)
    }
}

struct AddSourceView: View {
    @Environment(\.dismiss) private var dismiss
    var onAdd: (Source)->Void
    @State private var type: Source.Kind = .link
    @State private var name=""
    @State private var address=""
    @State private var username=""
    @State private var password=""
    @State private var http=false
    @State private var rights=false
    var valid: Bool {
        guard rights, let url=Playlist.webURL(address), http || url.scheme=="https" else { return false }
        return type != .provider || (!username.isEmpty && !password.isEmpty)
    }
    var body: some View {
        NavigationStack {
            Form {
                Section("Verbindungsart") {
                    Picker("Quelle",selection:$type) {
                        Text("M3U-Link").tag(Source.Kind.link)
                        Text("Anbieter-Account").tag(Source.Kind.provider)
                        Text("Direkter Stream").tag(Source.Kind.direct)
                    }.pickerStyle(.inline)
                }
                Section("Verbindung") {
                    TextField("Name (optional)",text:$name)
                    TextField(type == .provider ? "Server-URL, z. B. https://…" : "https://…",text:$address).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    if type == .provider {
                        TextField("Benutzername",text:$username).textInputAutocapitalization(.never).autocorrectionDisabled()
                        SecureField("Passwort",text:$password)
                        Text("Für Anbieter mit kompatiblem M3U-/Xtream-Zugang.").font(.caption).foregroundStyle(.secondary)
                    }
                }
                Section {
                    Toggle("HTTP-Verbindungen erlauben",isOn:$http)
                    if http { Text("HTTP ist unverschlüsselt. Links, Zugangsdaten und Streams können im Netzwerk mitgelesen werden. Verwende möglichst HTTPS.").font(.caption).foregroundStyle(.orange) }
                    Toggle("Ich darf diese Streams nutzen.",isOn:$rights)
                }
                Section {
                    Button {
                        let source=Source(name:name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty ? "Meine Playlist" : name,kind:type,address:address.trimmingCharacters(in:.whitespacesAndNewlines),username:username,password:password,allowHTTP:http)
                        onAdd(source); dismiss()
                    } label: { Text("Verbinden").fontWeight(.bold).frame(maxWidth:.infinity) }.disabled(!valid)
                }
            }.navigationTitle("Quelle hinzufügen").navigationBarTitleDisplayMode(.inline).toolbar { ToolbarItem(placement:.cancellationAction) { Button("Abbrechen"){dismiss()} } }
        }
    }
}

struct PlayerScreen: View {
    let channel: Channel
    @Environment(\.dismiss) private var dismiss
    @State private var player: AVPlayer
    @State private var failed=false
    @State private var ready=false
    init(channel:Channel) { self.channel=channel; _player=State(initialValue:AVPlayer(url:channel.url)) }
    var body: some View {
        VStack(spacing:16) {
            HStack {
                Button { player.pause(); dismiss() } label: { Image(systemName:"xmark.circle.fill").font(.title2) }.accessibilityLabel("Schließen")
                Spacer()
                VStack { Text(channel.name).font(.headline).lineLimit(1); Text(channel.group).font(.caption).foregroundStyle(.secondary) }
                Spacer()
                ShareLink(item:channel.name) { Image(systemName:"square.and.arrow.up").font(.title3) }.accessibilityLabel("Sendernamen teilen")
            }.padding()
            VideoPlayer(player:player).aspectRatio(16/9,contentMode:.fit)
            if failed {
                Text("Dieser Stream kann nicht abgespielt werden. Prüfe Verbindung, Anbieter-Zugang und Videoformat.").multilineTextAlignment(.center).foregroundStyle(.secondary).padding()
                Button("Erneut versuchen") { failed=false; ready=false; player.replaceCurrentItem(with:AVPlayerItem(url:channel.url)); player.play() }.buttonStyle(.borderedProminent)
            } else if !ready { ProgressView("Stream wird geladen …").padding() }
            Spacer()
        }.background(Color.black.ignoresSafeArea()).onAppear { player.play() }.onDisappear { player.pause() }
            .onReceive(NotificationCenter.default.publisher(for:.AVPlayerItemFailedToPlayToEndTime)) { note in
                if let item=note.object as? AVPlayerItem, item === player.currentItem { failed=true }
            }
            .task {
                while !Task.isCancelled {
                    if player.currentItem?.status == .failed { failed=true }
                    if player.currentItem?.status == .readyToPlay { ready=true }
                    try? await Task.sleep(nanoseconds:500_000_000)
                }
            }
    }
}
