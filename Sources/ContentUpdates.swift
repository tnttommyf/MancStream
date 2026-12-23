import Foundation
import CryptoKit

// Read previously installed design files offline.
actor ContentUpdates {
    private func digest(_ data:Data)->String {
        SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
    }
    func read(_ key:String) async throws -> String {
        let fm=FileManager.default
        let root=try fm.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:false).appendingPathComponent("Content240",isDirectory:true)
        let manifest=root.appendingPathComponent("catalog.json")
        if key=="local" {return (try? String(contentsOf:manifest,encoding:.utf8)) ?? "{}"}
        guard key.count==64 && key.allSatisfy({"0123456789abcdef".contains($0)}) else{throw URLError(.badURL)}
        let data=try Data(contentsOf:root.appendingPathComponent(key))
        guard digest(data)==key else{throw URLError(.cannotDecodeContentData)}
        return data.base64EncodedString()
    }
}
