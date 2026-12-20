import Foundation
import CryptoKit
import UIKit
import ImageIO

enum Posters {
    static let directory=FileManager.default.urls(for:.cachesDirectory,in:.userDomainMask)[0].appendingPathComponent("Posters221")
    static let session:URLSession = {
        let c=URLSessionConfiguration.ephemeral
        c.httpMaximumConnectionsPerHost=4
        c.timeoutIntervalForResource=8
        c.httpShouldSetCookies=false
        return URLSession(configuration:c)
    }()
    static func thumbnail(_ url:URL) async ->Data? {
        guard let (file,response)=try? await session.download(from:url),
              let http=response as? HTTPURLResponse,http.statusCode==200,
              response.expectedContentLength<12_000_000,
              let src=CGImageSourceCreateWithURL(file as CFURL,nil) else {return nil}
        let options:[CFString:Any]=[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceThumbnailMaxPixelSize:520,kCGImageSourceCreateThumbnailWithTransform:true]
        guard let image=CGImageSourceCreateThumbnailAtIndex(src,0,options as CFDictionary),
              image.width>48,image.height>48 else {return nil}
        return UIImage(cgImage:image).jpegData(compressionQuality:0.83)
    }
    static func tmdb(_ id:String,title:String,year:String) async ->URL? {
        guard Xtream.valid(id),let token=Bundle.main.object(forInfoDictionaryKey:"TMDBReadToken") as? String,!token.isEmpty,
              let url=URL(string:"https://api.themoviedb.org/3/movie/"+id) else {return nil}
        var request=URLRequest(url:url)
        request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")
        guard let (data,_)=try? await session.data(for:request),
              let row=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
              Xtream.text(row["id"])==id,
              ["title","original_title"].contains(where:{Xtream.text(row[$0]).localizedCaseInsensitiveCompare(title) == .orderedSame}),
              year.isEmpty || Xtream.text(row["release_date"]).hasPrefix(year),
              let path=row["poster_path"] as? String,path.hasPrefix("/") else {return nil}
        return URL(string:"https://image.tmdb.org/t/p/w500"+path)
    }
    static func load(_ item:Channel,source:Source,title:String,year:String) async ->String {
        let start=Date()
        defer { Timings.record("poster",start) }
        let key=source.id.uuidString+item.id+item.name+(item.logo?.absoluteString ?? "")
        let file=directory.appendingPathComponent(SHA256.hash(data:Data(key.utf8)).map{String(format:"%02x",$0)}.joined())
        if let data=try? Data(contentsOf:file){return data.base64EncodedString()}
        var result:Data?
        if let logo=item.logo {result=await thumbnail(logo)}
        var id=item.meta["tmdb"] ?? ""
        if result==nil,source.kind == .provider,item.id.hasPrefix("xc-movie-"),
           let client=try? Xtream(source),let details=try? await client.posterDetails(item) {
            if !details.1.isEmpty {id=details.1}
            for url in details.0 where url != item.logo {
                result=await thumbnail(url)
                if result != nil {break}
            }
        }
        if result==nil,item.category == .movies,let url=await tmdb(id,title:title,year:year){result=await thumbnail(url)}
        guard let data=result else {return ""}
        try? FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true)
        try? data.write(to:file,options:[.atomic,.completeFileProtection])
        return data.base64EncodedString()
    }
}
enum Timings {
    static func record(_ key:String,_ start:Date){
        UserDefaults.standard.set(Int(Date().timeIntervalSince(start)*1000),forKey:"ms."+key)
    }
}
