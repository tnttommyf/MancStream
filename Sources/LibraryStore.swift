import Foundation
import SwiftUI
import Security
import UniformTypeIdentifiers

enum Vault {
    static let service = "com.mancstream.iptv.sources"
    static func load() -> [Source] {
        let query: [String: Any] = [kSecClass as String:kSecClassGenericPassword, kSecAttrService as String:service,
                                    kSecAttrAccount as String:"sources", kSecReturnData as String:true, kSecMatchLimit as String:kSecMatchLimitOne]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return [] }
        return (try? JSONDecoder().decode([Source].self, from:data)) ?? []
    }
    static func save(_ sources: [Source]) throws {
        let data = try JSONEncoder().encode(sources)
        let query: [String: Any] = [kSecClass as String:kSecClassGenericPassword, kSecAttrService as String:service, kSecAttrAccount as String:"sources"]
        let status = SecItemUpdate(query as CFDictionary, [kSecValueData as String:data] as CFDictionary)
        if status == errSecItemNotFound {
            var add = query; add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            guard SecItemAdd(add as CFDictionary,nil) == errSecSuccess else { throw StreamError.storage }
        } else if status != errSecSuccess { throw StreamError.storage }
    }
}
@MainActor final class LibraryStore: ObservableObject {
    @Published private(set) var sources = Vault.load()
    private var indexes=[String:Int]()
    @Published var channels: [Channel] = [] {
        didSet { indexes.removeAll(keepingCapacity:true) }
    }
    func remember(_ item:Channel,at index:Int){ indexes[item.id]=index }
    func channel(_ id:String)->Channel? {
        if let n=indexes[id],channels.indices.contains(n),channels[n].id==id { return channels[n] }
        return channels.first { $0.id==id }
    }
    @Published var selected: Source?
    @Published var loading = false
    @Published var error: String?
    @Published var favorites = Set(UserDefaults.standard.stringArray(forKey:"favorites") ?? [])
    @Published var phase = ""
    var expandedParent = ""
    var providerError = ""
    var providerWarning = ""
    var account = [String:Int]()
    private var task: Task<Void,Never>?
    private var generation = UUID()
    private var cache: [UUID:[Channel]] = [:]
    private var cacheOrder: [UUID] = []
    private let selectionKey = "mancstream.activeSource"
    func restoreSelection() {
        let saved = UserDefaults.standard.string(forKey:selectionKey)
        if let source = sources.first(where: { $0.id.uuidString == saved }) ?? sources.first { open(source) }
    }
    private func cacheChannels(_ items: [Channel], for id: UUID) {
        cache[id] = items
        cacheOrder.removeAll { $0 == id }
        cacheOrder.append(id)
        while cacheOrder.count > 3 { cache.removeValue(forKey:cacheOrder.removeFirst()) }
    }
    func toggle(_ channel: Channel) {
        if favorites.contains(channel.id) { favorites.remove(channel.id) } else { favorites.insert(channel.id) }
        UserDefaults.standard.set(Array(favorites), forKey:"favorites")
    }
    static let presetIDs = ["9BAE8631-3B8E-4B44-9722-2685A8430911","1A4B5AF1-7C22-47D0-9FF1-68C04A9B2A88"]
    func savePreset(_ cmd:[String:Any]) {
        guard let key = cmd["id"] as? String, Self.presetIDs.contains(key),
              let id = UUID(uuidString:key),let name = cmd["name"] as? String,!name.isEmpty,
              let address = cmd["value"] as? String,let url = Playlist.webURL(address),
              url.user == nil,url.password == nil,url.query == nil,url.fragment == nil else { return }
        let plain = url.scheme == "http"
        guard !plain || cmd["allowHTTP"] as? Bool == true else { return }
        var user = cmd["user"] as? String ?? ""
        var pass = cmd["pass"] as? String ?? ""
        if user.isEmpty && pass.isEmpty,let old = sources.first(where: { $0.id == id && $0.address == address }) {
            user = old.username
            pass = old.password
        }
        guard !user.isEmpty,!pass.isEmpty else { return }
        let entry = Source(id:id,name:name,kind:.provider,address:address,username:user,password:pass,allowHTTP:plain)
        var next = sources.filter { $0.id != id }
        next.append(entry)
        do {
            try Vault.save(next)
            sources = next
            cache.removeValue(forKey:id)
            channels = []
            open(entry,forceRefresh:true)
        } catch { self.error = StreamError.storage.errorDescription }
    }
    func add(_ source: Source) {
        var entry = source
        let baseName = entry.name
        var number = 2
        while sources.contains(where: { $0.name.localizedCaseInsensitiveCompare(entry.name) == .orderedSame }) {
            entry.name = "\(baseName) (\(number))"
            number += 1
        }
        do { let next = sources + [entry]; try Vault.save(next); sources = next; open(entry,forceRefresh:true) }
        catch { self.error = "Quelle konnte nicht sicher gespeichert werden." }
    }
    func delete(_ source: Source) {
        do {
            let next = sources.filter { $0.id != source.id }
            try Vault.save(next); sources = next
            cache.removeValue(forKey:source.id)
            cacheOrder.removeAll { $0 == source.id }
            try? FileManager.default.removeItem(at:CatalogCache.snapshot(source))
            if source.kind == .file { try? FileManager.default.removeItem(at: localURL(source)) }
            if selected?.id == source.id {
                task?.cancel(); generation = UUID(); selected = nil; channels = []; loading = false
                UserDefaults.standard.removeObject(forKey:selectionKey)
                if let first = sources.first { open(first) }
            }
        } catch { self.error = "Quelle konnte nicht entfernt werden." }
    }
    func localURL(_ source: Source) -> URL {
        FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("mancstream-\(source.id.uuidString).m3u")
    }
    func importFile(_ file: URL) {
        let access = file.startAccessingSecurityScopedResource()
        defer { if access { file.stopAccessingSecurityScopedResource() } }
        do {
            let info = try file.resourceValues(forKeys:[.fileSizeKey])
            guard (info.fileSize ?? 0) <= 50_000_000 else { throw StreamError.tooLarge }
            let data = try Data(contentsOf:file)
            guard data.count <= 50_000_000 else { throw StreamError.tooLarge }
            let source = Source(name:file.deletingPathExtension().lastPathComponent,kind:.file,address:"",allowHTTP:true)
            let dest = localURL(source)
            try FileManager.default.createDirectory(at:dest.deletingLastPathComponent(),withIntermediateDirectories:true)
            try data.write(to:dest,options:[.atomic,.completeFileProtection])
            add(source)
        } catch { self.error = "Die M3U-Datei konnte nicht importiert werden." }
    }
    func open(_ source: Source, forceRefresh: Bool = false) {
        task?.cancel(); let request = UUID(); generation = request
        if selected?.id != source.id { channels = [] }
        selected = source; error = nil; loading = true
        expandedParent = ""
        phase = forceRefresh ? (source.kind == .provider ? "auth" : "import") : "restore"
        providerError = ""; providerWarning = ""; account = [:]
        UserDefaults.standard.set(source.id.uuidString,forKey:selectionKey)
        if source.kind != .provider, !forceRefresh, let saved = cache[source.id] {
            cacheChannels(saved,for:source.id)
            channels = saved; loading = false
            return
        }
        task = Task {
            do {
                let location=CatalogCache.snapshot(source)
                if !forceRefresh {
                    let saved=await Task.detached { () -> CatalogCache.Snapshot? in
                        guard let snapshot=try? JSONDecoder().decode(CatalogCache.Snapshot.self,from:Data(contentsOf:location,options:.mappedIfSafe)) else {return nil}
                        var rows=snapshot.items
                        CatalogCache.restore(source,into:&rows)
                        return CatalogCache.Snapshot(items:rows,account:snapshot.account)
                    }.value
                    guard generation == request else { return }
                    if let saved {
                        channels=saved.items; account=saved.account
                    } else { providerError="manual"; error="Bitte Playlist manuell aktualisieren." }
                    loading=false
                    return
                }
                var items: [Channel]
                if source.kind == .provider {
                    let client = try Xtream(source)
                    items = try await client.catalogue { stage in
                        await MainActor.run {
                            if self.generation == request { self.phase = stage }
                        }
                    }
                    guard generation == request else { return }
                    if !client.warning.isEmpty && !channels.isEmpty {
                        providerError=client.warning; error="Teilimport"; loading=false; return
                    }
                    providerWarning = client.warning
                    account = client.account
                } else { items = try await Self.fetch(source,file:localURL(source)) }
                guard !Task.isCancelled, generation == request else { return }
                let snapshot=CatalogCache.Snapshot(items:items,account:account)
                try await Task.detached { try CatalogCache.persist(snapshot,to:location) }.value
                guard !Task.isCancelled,generation==request else {return}
                if source.kind == .provider { CatalogCache.restore(source,into:&items) }
                if source.kind != .provider { cacheChannels(items,for:source.id) }
                channels = items; loading = false
            } catch {
                guard !Task.isCancelled, generation == request else { return }
                if source.kind == .provider { providerError = XCFailure.reason(error) }
                self.error = (error as? StreamError)?.errorDescription ?? "Die Quelle konnte nicht geladen werden. Prüfe Verbindung und Zugang."
                loading = false
            }
        }
    }
    func expandSeries(_ id:String) {
        guard let source = selected,source.kind == .provider,!loading,
              let parent = channels.first(where: { $0.id == id }) else { return }
        let request=generation
        expandedParent=id
        loading=true; phase="get_series_info"; error=nil; providerError=""
        task=Task {
            do {
                let episodes=try await Xtream(source).episodes(parent)
                guard generation==request else { return }
                channels.removeAll { $0.meta["parentID"] == id }
                var existing=Set(channels.map(\.id))
                channels.append(contentsOf:episodes.filter { existing.insert($0.id).inserted })
                let snapshot=channels
                Task.detached(priority:.utility) { CatalogCache.save(snapshot,source:source) }
            } catch {
                guard generation==request else { return }
                providerError=XCFailure.reason(error)
                self.error="Episoden konnten nicht geladen werden."
            }
            loading=false
        }
    }
    nonisolated static func fetch(_ source: Source, file: URL) async throws -> [Channel] {
        var base: URL?
        var data: Data
        if source.kind == .file {
            data = try Data(contentsOf:file)
        } else {
            guard let url = Playlist.webURL(source.address) else { throw StreamError.invalidURL }
            guard source.allowHTTP || url.scheme == "https" else { throw StreamError.invalidURL }
            if source.kind == .direct { return [Channel(name:source.name,group:"Live",url:url,logo:nil)] }
            let config = URLSessionConfiguration.ephemeral
            config.timeoutIntervalForRequest = 30; config.timeoutIntervalForResource = 90
            config.urlCache = nil
            let session = URLSession(configuration:config)
            defer { session.finishTasksAndInvalidate() }
            let (bytes,response) = try await session.bytes(from:url)
            guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode),
                  source.allowHTTP || response.url?.scheme == "https" else { throw StreamError.unavailable }
            base = response.url ?? url
            guard response.expectedContentLength < 50_000_001 else { throw StreamError.tooLarge }
            data = Data()
            for try await byte in bytes {
                data.append(byte)
                if data.count > 50_000_000 { throw StreamError.tooLarge }
            }
        }
        guard let text = String(data:data,encoding:.utf8) ?? String(data:data,encoding:.isoLatin1) else { throw StreamError.invalidPlaylist }
        let items = try Playlist.parse(text,base:base).filter { source.allowHTTP || $0.url.scheme == "https" }
        guard !items.isEmpty else { throw StreamError.invalidPlaylist }
        return items
    }
}
