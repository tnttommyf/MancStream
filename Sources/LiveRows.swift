import SwiftUI

@MainActor final class ProgrammeCache {
    private var rows=[String:(Date,[LiveProgramme])]()
    private var busy=0
    private var client:Xtream?
    func load(_ channel:Channel,source:Source?,local:() async -> [LiveProgramme]) async -> [LiveProgramme] {
        let key=(source?.id.uuidString ?? "")+channel.id
        if let entry=rows[key],entry.0>Date(){return entry.1}
        while busy>=2 {
            do{try await Task.sleep(nanoseconds:150_000_000)}catch{return []}
        }
        guard !Task.isCancelled else{return []}
        busy+=1
        defer{busy-=1}
        var list=await local()
        if list.isEmpty,let source,source.kind == .provider,!Task.isCancelled {
            if client?.source != source {client=try? Xtream(source)}
            list=(try? await client?.liveGuide(channel)) ?? []
        }
        if !Task.isCancelled {
            if rows.count>=120,let first=rows.keys.first {rows.removeValue(forKey:first)}
            rows[key]=(Date().addingTimeInterval(list.isEmpty ? 90:600),list)
        }
        return list
    }
}
struct ProgrammeRow:View {
    let station:Channel
    let current:Bool
    let german:Bool
    let favourite:Bool
    let tint:Color
    let canLoad:Bool
    let load:(Channel) async -> [LiveProgramme]
    let toggle:()->Void
    let choose:()->Void
    @State private var shows=[LiveProgramme]()
    @State private var guide=false
    private func range(_ show:LiveProgramme)->String {
        show.start.formatted(date:.omitted,time:.shortened)+" – "+show.end.formatted(date:.omitted,time:.shortened)
    }
    var body:some View {
        VStack(alignment:.leading,spacing:4){
            Button(action:choose){
                HStack {
                    AsyncImage(url:canLoad ? station.logo:nil){$0.resizable().scaledToFit()} placeholder:{Image(systemName:"tv")}.frame(width:42,height:30)
                    Text(station.name).lineLimit(2)
                    Spacer()
                    if current{Image(systemName:"speaker.wave.2.fill")}
                }.contentShape(Rectangle())
            }
            if !shows.isEmpty {
                Button {guide=true} label:{
                    // Rebuild programme labels only at schedule boundaries.
                    TimelineView(.explicit(([Date()]+shows.flatMap {[$0.start,$0.end]}).sorted())){ tick in
                        VStack(alignment:.leading,spacing:3){
                            if let p=shows.first(where:{$0.start<=tick.date && $0.end>tick.date}){
                                Text(p.title+" · "+range(p)).lineLimit(2)
                                TimelineView(.periodic(from:p.start,by:15)){ progress in
                                    ProgressView(value:min(1,max(0,progress.date.timeIntervalSince(p.start)/p.end.timeIntervalSince(p.start)))).tint(tint)
                                }
                            }
                            if let p=shows.first(where:{$0.start>tick.date}){
                                Text((german ? "Danach: ":"Next: ")+p.title).foregroundStyle(.secondary).lineLimit(1)
                            }
                        }.font(.caption).frame(maxWidth:.infinity,alignment:.leading).padding(.leading,50)
                    }
                }
            }
        }.buttonStyle(.plain).padding(8)
        .foregroundStyle(current ? tint:Color.white)
        .background(current ? Color.white.opacity(0.13):Color.clear,in:RoundedRectangle(cornerRadius:10))
        .contextMenu {
            Button(favourite ? (german ? "Aus Favoriten entfernen":"Remove from favourites"):(german ? "Zu Favoriten hinzufügen":"Add to favourites"),action:toggle)
            Button(german ? "Abbrechen":"Cancel",role:.cancel){}
        }
        .task(id:canLoad ? station.id:nil){
            guard canLoad else{return}
            while !Task.isCancelled {
                let next=await load(station)
                if Task.isCancelled{return}
                shows=next
                do{try await Task.sleep(nanoseconds:next.isEmpty ? 95_000_000_000:605_000_000_000)}catch{return}
            }
        }
        .sheet(isPresented:$guide){
            NavigationStack{
                List(shows){show in
                    VStack(alignment:.leading){Text(show.title);Text(show.start.formatted(date:.abbreviated,time:.omitted)+" · "+range(show)).font(.caption)}
                }.navigationTitle(station.name).toolbar{Button(german ? "Schließen":"Close"){guide=false}}
            }
        }
    }
}
