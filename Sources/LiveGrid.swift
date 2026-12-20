import SwiftUI
import AVKit

struct LiveGrid: View {
    let channels: [Channel]
    let expand: (Channel) -> Void
    let close: () -> Void
    var body: some View {
        let columns = channels.count == 1 ? 1 : 2
        LazyVGrid(columns:Array(repeating:GridItem(.flexible(),spacing:2),count:columns),spacing:2) {
            ForEach(channels) { item in
                LiveCell(item:item,muted:item.id != channels.first?.id)
                    .aspectRatio(16/9,contentMode:.fit)
                    .overlay(alignment:.bottomLeading) {
                        Text(item.name).font(.caption).lineLimit(1).padding(5).background(.black.opacity(0.65))
                    }
                    .contentShape(Rectangle())
                    .onTapGesture { expand(item) }
            }
        }
        .overlay(alignment:.topTrailing) {
            Button(action:close) { Image(systemName:"xmark.circle.fill").font(.title).padding(6) }
        }
    }
}

private struct LiveCell: View {
    let item: Channel
    let muted: Bool
    @State private var player: AVPlayer?
    var body: some View {
        ZStack {
            Color.black
            if let player { VideoPlayer(player:player).allowsHitTesting(false) }
        }
        .onAppear {
            let video = AVPlayer(url:item.url)
            video.isMuted = muted
            player = video
            video.play()
        }
        .onChange(of:muted) { _, flag in player?.isMuted = flag }
        .onDisappear {
            player?.pause()
            player?.replaceCurrentItem(with:nil)
            player = nil
        }
    }
}
