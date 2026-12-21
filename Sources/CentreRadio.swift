import AVFoundation
import WebKit

@MainActor final class CentreRadio {
    static let shared = CentreRadio()
    private let audio = AVPlayer()
    private weak var screen: WKWebView?
    private var status: NSKeyValueObservation?
    private var end: NSObjectProtocol?
    private var metadata: NSKeyValueObservation?
    private var retry: Task<Void,Never>?
    private var sleeper: Task<Void,Never>?
    private var source: URL?
    private var attempts = 0

    func tune(_ address:String,web:WKWebView) {
        screen=nil; stop()
        screen = web
        guard let url=URL(string:address),url.scheme=="https" else {return}
        source=url
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback)
            try AVAudioSession.sharedInstance().setActive(true)
            start()
        } catch {stop("failed")}
    }
    private func inform(_ text:String,_ done:Bool=false) {
        screen?.callAsyncJavaScript("window.radioEvent?.(text,done)",arguments:["text":text,"done":done],in:nil,in:.page,completionHandler:nil)
    }
    private func start() {
        guard let url=source else {return}
        let item=AVPlayerItem(url:url)
        if let end {NotificationCenter.default.removeObserver(end)}
        end=NotificationCenter.default.addObserver(forName:.AVPlayerItemFailedToPlayToEndTime,object:item,queue:.main){[weak self] _ in
            Task { @MainActor in self?.recover(item) }
        }
        status=item.observe(\.status,options:[.new]){[weak self] item,_ in
            Task { @MainActor in
                guard let self, self.audio.currentItem === item else {return}
                if item.status == .failed {self.recover(item)}
                if item.status == .readyToPlay {self.inform("")}
            }
        }
        metadata=item.observe(\.timedMetadata,options:[.new]){[weak self] item,_ in
            Task { @MainActor in
                guard let self,self.audio.currentItem === item else {return}
                let text=(item.timedMetadata ?? []).compactMap{$0.stringValue}.joined(separator:" · ")
                if !text.isEmpty {self.inform(text)}
            }
        }
        audio.replaceCurrentItem(with:item)
        audio.play()
    }
    private func recover(_ item:AVPlayerItem){
        guard item === audio.currentItem, retry==nil else {return}
        guard attempts<4 else {stop("failed");return}
        attempts+=1
        let seconds=1 << (attempts-1)
        retry=Task {
            do {try await Task.sleep(nanoseconds:UInt64(seconds)*1_000_000_000)} catch {return}
            retry=nil
            start()
        }
    }
    func timer(_ minutes:Int){
        sleeper?.cancel()
        guard (1...120).contains(minutes) else {return}
        sleeper=Task {
            do {try await Task.sleep(nanoseconds:UInt64(minutes)*60_000_000_000)} catch {return}
            stop()
        }
    }
    private func stop(_ message:String=""){
        retry?.cancel();retry=nil;sleeper?.cancel();status=nil;metadata=nil
        if let end {NotificationCenter.default.removeObserver(end)}
        end=nil;attempts=0;source=nil;audio.pause();audio.replaceCurrentItem(with:nil)
        inform(message,true)
        screen=nil
    }
}
