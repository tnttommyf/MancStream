import Foundation
enum SleepCountdown {
    static let options = [15,30,45,60,90,120]
    static func remaining(until deadline:Date,now:Date) -> Int {
        max(0,Int(ceil(deadline.timeIntervalSince(now))))
    }
    static func label(until deadline:Date,now:Date) -> String {
        let seconds = remaining(until:deadline,now:now)
        return String(format:"%02d:%02d",seconds/60,seconds%60)
    }
}
