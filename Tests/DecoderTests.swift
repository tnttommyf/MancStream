import XCTest
@testable import MancStream

final class DecoderTests:XCTestCase {
    func testPoster() async throws {
        let url=URL(string:"http://127.0.0.1:8080/poster.png")!
        let item=Channel(name:"Test",group:"Movie",url:url,logo:url)
        let source=Source(name:"Fixture",kind:.link,address:"http://127.0.0.1:8080",allowHTTP:true)
        let data=await Posters.load(item,source:source,title:"Test",year:"")
        XCTAssertFalse(data.isEmpty)
        let cached=await Posters.load(item,source:source,title:"Test",year:"")
        XCTAssertEqual(data,cached)
    }
    @MainActor func testFrames() async throws {
        for file in ["h264.mkv","h264.mp4","hls.m3u8","vp9.webm","vp8.webm","legacy.flv","wmv.wmv","mpeg2.mpg","mpeg4.avi","hevc.mp4","av1.mp4","tone.flac","tone.dts","tone.opus"] {
            let url=URL(string:"http://127.0.0.1:8080/"+file)!
            let session=PlaybackSession(url:url)
            let start=Date()
            session.decode(from:0)
            var seen=false
            for _ in 0..<50 {
                try await Task.sleep(nanoseconds:100_000_000)
                if file.hasPrefix("tone.") ? session.position>0.2 : session.hasDecodedFrame {
                    seen=true;break
                }
            }
            print("DECODE",file,seen,"ms",Int(Date().timeIntervalSince(start)*1000))
            session.expire()
            XCTAssertTrue(session.expired)
            XCTAssertFalse(session.running)
            session.close()
            if file=="h264.mkv" {XCTAssertTrue(seen)}
        }
    }
}
