import AVFoundation
import SwiftUI
import KSPlayer

// Kept only for a continuous run of episodes.
final class TrackPreferences {
    var audio:String?
    var subtitle:String?
    static func key(_ option:AVMediaSelectionOption)->String {
        option.extendedLanguageTag ?? option.displayName
    }
    @MainActor func restore(_ session:PlaybackSession,_ captions:SubtitleModel) async {
        guard audio != nil || subtitle != nil else{return}
        if let engine=session.decoder {
            if let audio,let track=engine.tracks(mediaType:.audio).first(where:{($0.languageCode ?? $0.name)==audio}),!track.isEnabled {
                engine.select(track:track)
            }
            if let subtitle {captions.selectedSubtitleInfo=engine.infos.first{$0.name==subtitle}}
        } else if let item=session.player.currentItem {
            for characteristic in [AVMediaCharacteristic.audible,.legible] {
                guard let choice=characteristic == .audible ? audio:subtitle,
                      let group=try? await item.asset.loadMediaSelectionGroup(for:characteristic),
                      !Task.isCancelled,session.player.currentItem === item else{continue}
                if choice.isEmpty && group.allowsEmptySelection {item.select(nil,in:group)}
                else if let opt=group.options.first(where:{Self.key($0)==choice}) {item.select(opt,in:group)}
            }
        }
    }
}

struct EmbeddedCaptions:View {
    @ObservedObject var model:SubtitleModel
    let engine:KSMEPlayer
    var body:some View {
        VStack {
            Spacer()
            ForEach(model.parts){ part in
                if let text=part.text {Text(text.string).foregroundStyle(.white).padding(4).background(.black.opacity(0.75))}
                if let image=part.image {Image(uiImage:image).resizable().scaledToFit()}
            }
        }.padding(.bottom,58).task(id:model.selectedSubtitleInfo?.subtitleID) {
            while !Task.isCancelled {
                _=model.subtitle(currentTime:engine.currentPlaybackTime)
                if model.selectedSubtitleInfo == nil {break}
                do{try await Task.sleep(nanoseconds:150_000_000)}catch{return}
            }
        }
    }
}

struct TrackPicker:View {
    @ObservedObject var session:PlaybackSession
    @ObservedObject var model:SubtitleModel
    let preferences:TrackPreferences
    let german:Bool
    @Environment(\.dismiss) private var dismiss
    @State private var audio:AVMediaSelectionGroup?
    @State private var subs:AVMediaSelectionGroup?
    @State private var loaded=false
    private var off:String {german ? "Untertitel aus":"Subtitles off"}
    private func row(_ title:String,_ checked:Bool,_ action:@escaping()->Void)->some View {
        Button{action();dismiss()} label:{
            HStack{Text(title);Spacer();if checked{Image(systemName:"checkmark")}}
        }
    }
    private func native(_ item:AVPlayerItem,_ group:AVMediaSelectionGroup,_ sub:Bool)->some View {
        let selected=item.currentMediaSelection.selectedMediaOption(in:group)
        return Section(sub ? (german ? "Untertitel":"Subtitles"):(german ? "Tonspuren":"Audio")){
            if sub && group.allowsEmptySelection {
                row(off,selected==nil){item.select(nil,in:group);preferences.subtitle=""}
            }
            ForEach(group.options.indices,id:\.self){ i in
                let option=group.options[i]
                row(option.displayName,selected==option){
                    item.select(option,in:group)
                    if sub {preferences.subtitle=TrackPreferences.key(option)}
                    else {preferences.audio=TrackPreferences.key(option)}
                }
            }
        }
    }
    @ViewBuilder private func embedded(_ engine:KSMEPlayer)->some View {
        let tracks=engine.tracks(mediaType:.audio)
        let captions=engine.infos
        if !tracks.isEmpty {
            Section(german ? "Tonspuren":"Audio"){
                ForEach(tracks,id:\.trackID){track in
                    row(track.name,track.isEnabled){
                        preferences.audio=track.languageCode ?? track.name
                        if !track.isEnabled {engine.select(track:track)}
                    }
                }
            }
        }
        if !captions.isEmpty {
            Section(german ? "Untertitel":"Subtitles"){
                row(off,model.selectedSubtitleInfo==nil){model.selectedSubtitleInfo=nil;preferences.subtitle=""}
                ForEach(captions.indices,id:\.self){ i in
                    let info=captions[i]
                    row(info.name,info.subtitleID==model.selectedSubtitleInfo?.subtitleID){
                        model.selectedSubtitleInfo=info;preferences.subtitle=info.name
                    }
                }
            }
        }
        if tracks.isEmpty && captions.isEmpty {empty}
    }
    private var empty:some View {Text(german ? "Keine auswählbaren Spuren":"No selectable tracks")}
    var body:some View {
        NavigationStack {
            List {
                if let engine=session.decoder {embedded(engine)}
                else if let item=session.player.currentItem {
                    if let audio {native(item,audio,false)}
                    if let subs {native(item,subs,true)}
                    if !loaded {ProgressView()}else if audio==nil && subs==nil {empty}
                }
            }.navigationTitle(german ? "Ton und Untertitel":"Audio and subtitles")
            .toolbar{Button(german ? "Schließen":"Close"){dismiss()}}
            .task {
                guard session.decoder==nil,let item=session.player.currentItem else{return}
                audio=try? await item.asset.loadMediaSelectionGroup(for:.audible)
                subs=try? await item.asset.loadMediaSelectionGroup(for:.legible)
                loaded=true
            }
        }.presentationDetents([.medium,.large])
    }
}
