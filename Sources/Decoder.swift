import SwiftUI
import AVKit
import KSPlayer

struct SilentDecoderLog:LogHandler {
    func log(level:LogLevel,message:CustomStringConvertible,file:String,function:String,line:UInt) {}
}
// Only the container determines size. The player stays mounted as controls fade.
struct PlaybackViewport<Content: View>: View {
    let expanded: Bool
    @ViewBuilder let content: () -> Content

    var body: some View {
        ZStack {
            if expanded { Color.clear }
            else { Color.clear.aspectRatio(16/9, contentMode: .fit) }
        }.overlay {
            GeometryReader { viewport in
                content().frame(width: viewport.size.width, height: viewport.size.height)
            }
        }
    }
}

struct DecoderSurface:UIViewRepresentable {
    let engine:KSMEPlayer
    let gravity:AVLayerVideoGravity
    func makeUIView(context:Context)->UIView {engine.view ?? UIView()}
    func updateUIView(_ uiView:UIView,context:Context){
        let mode: UIView.ContentMode = gravity == .resizeAspectFill ? .scaleAspectFill : gravity == .resize ? .scaleToFill:.scaleAspectFit
        if engine.contentMode != mode { engine.contentMode = mode }
    }
}
struct DecoderControls:View {
    let engine:KSMEPlayer
    let german:Bool
    @State private var target:Double?
    var body:some View {
        TimelineView(.periodic(from:Date(),by:0.5)){_ in
            VStack {
                Spacer()
                HStack {
                    Button { if engine.isPlaying {engine.pause()}else{engine.play()} } label:{Image(systemName:engine.isPlaying ? "pause.fill":"play.fill")}
                    if engine.duration.isFinite && engine.duration>0 {
                        Slider(value:Binding(get:{target ?? max(0,min(engine.duration,engine.currentPlaybackTime))},set:{target=$0}),in:0...engine.duration,onEditingChanged:{editing in
                            if !editing,let t=target {engine.seek(time:t){_ in};target=nil}
                        })
                    }
                    Menu {
                        ForEach(engine.tracks(mediaType:.audio),id:\.trackID){track in
                            Button(track.name){engine.select(track:track)}
                        }
                    } label:{Image(systemName:"speaker.wave.2")}
                    if let pip=engine.pipController {
                        Button {pip.startPictureInPicture()} label:{Image(systemName:"pip.enter")}.disabled(!pip.isPictureInPicturePossible)
                    }
                }.padding(12).background(.black.opacity(0.7))
            }
        }
    }
}

extension PlaybackSession:MediaPlayerDelegate {
    func readyToPlay(player:some MediaPlayerProtocol) {}
    func changeBuffering(player:some MediaPlayerProtocol,progress:Int) {}
    func playBack(player:some MediaPlayerProtocol,loopCount:Int) {}
    func changeLoadState(player:some MediaPlayerProtocol) {
        guard let engine=player as? KSMEPlayer,decoder === engine else {return}
        flush(running)
    }
    func finish(player:some MediaPlayerProtocol,error:Error?) {
        guard let engine=player as? KSMEPlayer,decoder === engine,let error else {return}
        decoderFailure=(error as NSError).code
    }
}
