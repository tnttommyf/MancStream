import Foundation
import CryptoKit

// Isolated from all provider clients, cookies and user settings.
actor ContentUpdates {
    private var pending:Data?
    private func digest(_ data:Data)->String {
        SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
    }
    func read(_ key:String) async throws -> String {
        let fm=FileManager.default
        var root=try fm.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent("Content240",isDirectory:true)
        try fm.createDirectory(at:root,withIntermediateDirectories:true)
        var attrs=URLResourceValues()
        attrs.isExcludedFromBackup=true
        try root.setResourceValues(attrs)
        let manifest=root.appendingPathComponent("catalog.json")
        if key=="local" {return (try? String(contentsOf:manifest,encoding:.utf8)) ?? "{}"}
        if key=="commit",let data=pending {
            try data.write(to:manifest,options:.atomic)
            pending=nil
            return "OK"
        }
        let secret=root.appendingPathComponent("installation")
        if !fm.fileExists(atPath:secret.path) {
            let random=SymmetricKey(size:.bits256).withUnsafeBytes{Data($0)}
            try Data(digest(random).utf8).write(to:secret,options:[.atomic,.completeFileProtectionUntilFirstUserAuthentication])
        }
        let token=try Data(contentsOf:secret)
        if key=="id" {return String(digest(token).prefix(20))}
        let isCatalog=key=="catalog"
        guard isCatalog || (key.count==64 && key.allSatisfy({"0123456789abcdef".contains($0)})) else{throw URLError(.badURL)}
        let file=root.appendingPathComponent(key)
        if !isCatalog,let existing=try? Data(contentsOf:file),digest(existing)==key{return existing.base64EncodedString()}
        let path=isCatalog ? "catalog":"asset/"+key
        var request=URLRequest(url:URL(string:"https://mancstream.tommyf.prod.page/v1/"+path)!,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:25)
        request.setValue("Bearer "+String(decoding:token,as:UTF8.self),forHTTPHeaderField:"Authorization")
        let session=URLSession(configuration:.ephemeral,delegate:UpdateOrigin(),delegateQueue:nil)
        defer {session.finishTasksAndInvalidate()}
        let (data,response)=try await session.data(for:request)
        guard let http=response as? HTTPURLResponse,data.count<=4194304 else{throw URLError(.badServerResponse)}
        if http.statusCode==403{return "DENIED"}
        guard http.statusCode==200 else{throw URLError(.badServerResponse)}
        if isCatalog {pending=data; return String(decoding:data,as:UTF8.self)}
        guard digest(data)==key else{throw URLError(.cannotDecodeContentData)}
        try data.write(to:file,options:.atomic)
        return data.base64EncodedString()
    }
}
private final class UpdateOrigin:NSObject,URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping @Sendable (URLRequest?)->Void){completionHandler(nil)}
}
