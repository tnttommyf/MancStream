import AVFoundation
import SwiftUI
import UniformTypeIdentifiers

// Temporary diagnostic branch only. Never serialize AV objects, strings from
// the provider, wall-clock dates, URLs, titles, IDs or error descriptions.
struct TemporaryLiveReport: Transferable {
    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .plainText) { (_: TemporaryLiveReport) in
            await MainActor.run { LiveTrace.shared.export() }
        }.suggestedFileName("MancStream-Live-TV.txt")
    }
}

@MainActor final class LiveTrace {
    static let shared = LiveTrace()
    enum Event: String { case open, tune, tick, retry, stall, end, fail, jump, errorLog }
    private var rows = [String]()
    private var start = ProcessInfo.processInfo.systemUptime
    private var lastTick: Double?
    private weak var previous: AVPlayerItem?
    private var generation = 0
    private var observers = [NSObjectProtocol]()
    private func detach() {
        for token in observers { NotificationCenter.default.removeObserver(token) }
        observers.removeAll()
    }
    private func attach(_ item: AVPlayerItem, _ player: AVPlayer) {
        detach()
        previous = item
        generation += 1
        let events: [(Notification.Name,Event)] = [
            (AVPlayerItem.playbackStalledNotification,.stall),
            (AVPlayerItem.didPlayToEndTimeNotification,.end),
            (AVPlayerItem.failedToPlayToEndTimeNotification,.fail),
            (AVPlayerItem.timeJumpedNotification,.jump),
            (AVPlayerItem.newErrorLogEntryNotification,.errorLog)]
        for (name,event) in events {
            observers.append(NotificationCenter.default.addObserver(forName:name,object:item,queue:.main) { [weak player, weak item] _ in
                Task { @MainActor in
                    guard let item, let player, player.currentItem === item, self.previous === item else {return}
                    self.sample(player,event)
                }
            })
        }
    }
    private func number(_ value: Double?) -> String {
        guard let value, value.isFinite else {return "-"}
        return String(format:"%.3f",value)
    }
    func sample(_ player: AVPlayer,_ event: Event, list: Bool = false, interrupted: Bool = false, stalled: Bool = false) {
        let now = ProcessInfo.processInfo.systemUptime
        if event == .open {
            detach()
            previous = nil
            generation = 0
            start = now
            lastTick = nil
            rows.removeAll()
        }
        let item = player.currentItem
        if let item, previous !== item { attach(item,player) }
        let gap = lastTick.map { now - $0 }
        if event == .tick { lastTick = now }
        let position = item?.currentTime().seconds ?? .nan
        var ahead = 0.0
        for range in item?.loadedTimeRanges ?? [] {
            let span = range.timeRangeValue
            if span.start.seconds <= position && position <= span.end.seconds {
                ahead = max(ahead,span.end.seconds-position)
            }
        }
        let reason: String
        switch player.reasonForWaitingToPlay {
        case .toMinimizeStalls: reason = "buffer"
        case .evaluatingBufferingRate: reason = "evaluate"
        case .noItemToPlay: reason = "noItem"
        case nil: reason = "-"
        default: reason = "other"
        }
        let access = item?.accessLog()?.events.last
        let failure = item?.error as NSError?
        let underlying = failure?.userInfo[NSUnderlyingErrorKey] as? NSError
        let fields: [String] = [
            number(now-start),event.rawValue,String(generation),number(gap),
            event == .tick ? (list ? "list":"video") : "-",
            String(player.timeControlStatus.rawValue),reason,number(Double(player.rate)),
            number(position),number(ahead),item?.isPlaybackBufferEmpty == true ? "1":"0",
            item?.isPlaybackLikelyToKeepUp == true ? "1":"0",
            String(access?.numberOfStalls ?? -1),String(access?.numberOfDroppedVideoFrames ?? -1),
            String(access?.numberOfBytesTransferred ?? -1),number(access?.transferDuration),
            number(access?.observedBitrate),number(access?.indicatedBitrate),
            String(item?.errorLog()?.events.last?.errorStatusCode ?? 0),
            String(failure?.code ?? 0),String(underlying?.code ?? 0),
            interrupted ? "1":"0",stalled ? "1":"0"
        ]
        rows.append(fields.joined(separator:" "))
        if rows.count > 4200 {rows.removeFirst(100)}
    }
    func export() -> Data {
        let header = "MancStream 2.4.5 iOS Live TV diagnostic 1\nseconds event item sinceTick view control wait rate mediaSeconds aheadSeconds empty likely stalls drops bytes transferSeconds observedBps indicatedBps lastStatus avCode underlying interrupted watchdog\n"
        return Data((header + rows.joined(separator:"\n") + "\n").utf8)
    }
}
