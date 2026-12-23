import SwiftUI
import AVFoundation
import XCTest
@testable import MediaHost

final class DecoderTests:XCTestCase {
    func testHealth(){
        var h=StreamHealth()
        for second in 0..<3600 {
            let waiting=second%120<4
            let state=h.update(now:Double(second),position:Double(second),playing:!waiting,waitingForData:waiting)
            XCTAssertFalse(state.stalled)
        }
        for i in 0...30 {
            let state=h.update(now:3600+Double(i),position:3599,playing:false,waitingForData:true)
            XCTAssertEqual(state.stalled,i==30)
        }
        XCTAssertFalse(h.update(now:4000,position:3600,playing:false,waitingForData:true).stalled)
        XCTAssertEqual(StreamHealth.delays.count,5)
    }
    @MainActor func testSwitch() {
        let session=PlaybackSession(url:URL(string:"http://127.0.0.1:8080/h264.mp4")!,live:true)
        let player=session.player
        session.play()
        SleepClock.shared.set(Date().addingTimeInterval(60))
        let deadline=SleepClock.shared.deadline
        session.protectTransition()
        XCTAssertTrue(session.transition)
        session.tune(URL(string:"http://127.0.0.1:8080/hls.m3u8")!)
        XCTAssertTrue(player === session.player)
        XCTAssertEqual(deadline,SleepClock.shared.deadline)
        SleepClock.shared.set(Date().addingTimeInterval(-1))
        session.checkDeadline()
        XCTAssertTrue(session.expired)
        XCTAssertNil(player.currentItem)
        session.close()
    }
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

private struct SurfaceProbe: UIViewRepresentable {
    let surface: UIView
    func makeUIView(context: Context) -> UIView { surface }
    func updateUIView(_ uiView: UIView, context: Context) {}
}

extension DecoderTests {
    @MainActor func testViewport() async throws {
        let surface = UIView()
        func screen(_ expanded: Bool, _ controls: Bool) -> some View {
            PlaybackViewport(expanded: expanded) {
                SurfaceProbe(surface: surface).overlay {
                    if controls { Color.white.frame(width: 200, height: 50) }
                }
            }
        }
        let host = UIHostingController(rootView: screen(false,true))
        host.safeAreaRegions = []
        let size = CGSize(width: 844, height: 390)
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene:scene)
        let parentController = UIViewController()
        window.rootViewController = parentController
        window.isHidden = false
        defer { window.isHidden = true }
        parentController.addChild(host)
        parentController.view.addSubview(host.view)
        host.view.frame = CGRect(origin: .zero, size: size)
        host.didMove(toParent:parentController)
        try await Task.sleep(nanoseconds:300_000_000)
        XCTAssertNotNil(surface.window)
        host.view.layoutIfNeeded()
        XCTAssertEqual(surface.bounds.width, 390 * 16.0 / 9, accuracy: 1)
        let parent = surface.superview
        for visible in [true,false,true,false] {
            host.rootView = screen(true,visible)
            try await Task.sleep(nanoseconds:200_000_000)
            host.view.setNeedsLayout()
            host.view.layoutIfNeeded()
            XCTAssertEqual(surface.bounds.size,size)
            XCTAssertTrue(surface.superview === parent)
        }
    }

    @MainActor func testPlaybackClocks() async throws {
        for file in ["sync.mp4","sync.mkv"] {
            let url = URL(string:"http://127.0.0.1:8080/"+file)!
            let session = PlaybackSession(url:url)
            defer { session.close() }
            let output = AVPlayerItemVideoOutput(pixelBufferAttributes:nil)
            if file.hasSuffix("mp4") {
                let item = AVPlayerItem(url:url)
                item.add(output)
                session.player.replaceCurrentItem(with:item)
                session.player.play()
            } else {
                session.decode(from:0)
            }
            var offsets = [Double]()
            for _ in 0..<1250 {
                try await Task.sleep(nanoseconds:100_000_000)
                let time = session.position
                if time >= 120 { break }
                guard time > 2, session.running else { continue }
                if let info = session.decoder?.dynamicInfo {
                    offsets.append(abs(info.audioVideoSyncDiff))
                } else {
                    let clock = session.player.currentTime()
                    var pts = CMTime.invalid
                    if output.copyPixelBuffer(forItemTime:clock,itemTimeForDisplay:&pts) != nil, pts.isNumeric {
                        offsets.append(abs(pts.seconds-clock.seconds))
                    }
                }
            }
            XCTAssertGreaterThan(session.position,115)
            XCTAssertGreaterThan(offsets.count,800)
            guard !offsets.isEmpty else { continue }
            let p95 = offsets.sorted()[offsets.count*95/100]
            let info = session.decoder?.dynamicInfo
            let drops = info.map { Int($0.droppedVideoFrameCount) } ?? session.player.currentItem?.accessLog()?.events.last?.numberOfDroppedVideoFrames
            print("SYNC_METRIC",file,session.position,"samples",offsets.count,"p95 seconds",p95,"drops",drops as Any,"fps",info?.displayFPS as Any)
            XCTAssertLessThan(p95,0.1)
        }
    }
}

extension DecoderTests {
    @MainActor func testRollingLive() async throws {
        let session = PlaybackSession(url:URL(string:"http://127.0.0.1:8080/rolling.m3u8")!,live:true)
        defer { session.close() }
        let item = try XCTUnwrap(session.player.currentItem)
        let layer = AVPlayerLayer(player:session.player)
        layer.frame = CGRect(x:0,y:0,width:320,height:180)
        let window = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.windows.first }.first)
        window.layer.addSublayer(layer)
        defer { layer.removeFromSuperlayer() }
        XCTAssertEqual(item.preferredForwardBufferDuration,0)
        XCTAssertEqual(session.player.audiovisualBackgroundPlaybackPolicy,.continuesIfPossible)
        session.play()
        var health = StreamHealth()
        var advances = 0
        var last = 0.0
        for second in 0..<920 {
            try await Task.sleep(nanoseconds:1_000_000_000)
            if [12,45].contains(second) { session.livePictureTransition(true) }
            if [14,47].contains(second) { session.livePictureTransition(false) }
            let now = session.position
            XCTAssertTrue(session.player.currentItem === item)
            XCTAssertFalse(health.update(now:Double(second),position:now,playing:session.running,
                waitingForData:session.player.timeControlStatus == .waitingToPlayAtSpecifiedRate).stalled)
            if now > last+0.5 { advances += 1 }
            last=now
        }
        print("SYNC_METRIC live advancing seconds",advances,"stalls",item.accessLog()?.events.last?.numberOfStalls as Any)
        XCTAssertTrue(layer.isReadyForDisplay)
        XCTAssertGreaterThan(advances,900)
    }
}
