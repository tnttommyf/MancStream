import SwiftUI
import AVKit
import KSPlayer

struct SilentDecoderLog:LogHandler {
    func log(level:LogLevel,message:CustomStringConvertible,file:String,function:String,line:UInt) {}
}
struct DecoderSurface:UIViewRepresentable {
    let engine:KSMEPlayer
    let gravity:AVLayerVideoGravity
    func makeUIView(context:Context)->UIView {engine.view ?? UIView()}
    func updateUIView(_ uiView:UIView,context:Context){
        engine.contentMode=gravity == .resizeAspectFill ? .scaleAspectFill : gravity == .resize ? .scaleToFill:.scaleAspectFit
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
