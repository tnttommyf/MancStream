import Foundation
@main struct XtreamSmoke {
    static func main() async throws {
        var source=Source(name:"Fixture",kind:.provider,address:"http://127.0.0.1:8080/test",username:"a+b &",password:"p?/+#",allowHTTP:true)
        let client=try Xtream(source)
        let items=try await client.catalogue { _ in }
        precondition(items.count==12002 && client.warning.isEmpty)
        precondition(client.account["max_connections"]==3)
        precondition(items[0].group=="get_live_categories" && items[0].category == .live)
        precondition(items[0].logo?.path=="/logos/news.png" && items[0].url.port==8080)
        precondition(items[1].group=="get_vod_categories" && items[1].url.pathExtension=="mkv")
        let details=try await client.posterDetails(items[1])
        precondition(details.0.first?.path=="/poster.jpg" && details.1=="42")
        let recovered=try await client.recovery(items[1])
        precondition(recovered?.lastPathComponent=="1.mp4")
        precondition(recovered?.absoluteString.contains("/movie/a%2Bb%20%26/p%3F%2F%2B%23/")==true)
        let series=items.last!
        precondition(series.group=="get_series_categories" && series.logo != nil)
        let episodes=try await client.episodes(series)
        precondition(episodes.first?.name=="Example S2E3 Pilot")
        precondition(episodes.first?.url.lastPathComponent=="91.mp4")
        precondition(items[1].url.lastPathComponent=="1.mkv")
        precondition(episodes.first?.url.absoluteString.contains("/series/")==true)
        source.password="invalid"
        do { try await Xtream(source).authenticate();fatalError("Expected login rejection") }
        catch let e as XCFailure { precondition(e.code=="auth") }
        print("Xtream loopback checks passed")
    }
}
