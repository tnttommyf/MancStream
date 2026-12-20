import AVKit
import SwiftUI

struct StationList: View {
    let stations: [Channel]
    let current: String
    let choose:(Channel)->Void
    var body: some View {
        LazyVStack(alignment:.leading,spacing:4) {
            ForEach(stations) { station in
                Button { choose(station) } label: {
                    HStack {
                        AsyncImage(url:station.logo) { image in
                            image.resizable().scaledToFit()
                        } placeholder:{Image(systemName:"tv")}
                        .frame(width:42,height:30)
                        Text(station.name).lineLimit(2)
                        Spacer()
                        if current==station.id { Image(systemName:"speaker.wave.2.fill") }
                    }.padding(8)
                    .foregroundStyle(current==station.id ? playerAccent : Color.white)
                    .background(current==station.id ? Color.white.opacity(0.13) : Color.clear,in:RoundedRectangle(cornerRadius:10))
                }
            }
        }
    }
}

struct StationNotice: View {
    let station:Channel
    let programme:String
    var body: some View {
        HStack {
            AsyncImage(url:station.logo) { image in
                image.resizable().scaledToFit().frame(width:44,height:36)
            } placeholder:{EmptyView()}
            VStack(alignment:.leading) {
                Text(station.name).bold()
                if !programme.isEmpty { Text(programme).font(.caption) }
            }
        }.lineLimit(2).foregroundStyle(.white).padding(10)
        .background(.black.opacity(0.78),in:RoundedRectangle(cornerRadius:12))
    }
}

struct LiveActions {
    let stations:[Channel]
    let current:Channel
    let programme:String
    let showNotice:Bool
    let german:Bool
    let step:(Int)->Void
    let choose:(Channel)->Void
}

// AVKit moves its video surface during a system fullscreen transition.
// Keep the existing AVPlayer and put only the channel controls above it.
@MainActor final class FullScreenStations: NSObject,UIGestureRecognizerDelegate {
    var actions:LiveActions? { didSet { refresh() } }
    private weak var container:UIView?
    private var swipes=[UISwipeGestureRecognizer]()
    private let bar=UIStackView()
    private var panel:UIHostingController<AnyView>?
    private var notice:UIHostingController<AnyView>?
    func attach(to view:UIView) {
        remove()
        guard let actions else { return }
        container=view
        bar.axis = .horizontal
        bar.spacing=6
        let titles=actions.german ? ["Vorheriger Sender","Senderliste","Nächster Sender"] : ["Previous channel","Channels","Next channel"]
        for (i,symbol) in ["backward.end.fill","list.bullet","forward.end.fill"].enumerated() {
            let item=UIButton(type:.system)
            item.accessibilityLabel=titles[i]
            item.setImage(UIImage(systemName:symbol),for:.normal)
            item.backgroundColor=UIColor.black.withAlphaComponent(0.65)
            item.tintColor = .white
            item.layer.cornerRadius=10
            item.widthAnchor.constraint(equalToConstant:44).isActive=true
            item.addAction(UIAction { [weak self] _ in
                if i==1 { self?.toggle() } else { self?.actions?.step(i-1) }
            },for:.touchUpInside)
            bar.addArrangedSubview(item)
        }
        view.addSubview(bar)
        bar.translatesAutoresizingMaskIntoConstraints=false
        NSLayoutConstraint.activate([
            bar.trailingAnchor.constraint(equalTo:view.safeAreaLayoutGuide.trailingAnchor,constant:-10),
            bar.topAnchor.constraint(equalTo:view.safeAreaLayoutGuide.topAnchor,constant:62),
            bar.heightAnchor.constraint(equalToConstant:44)
        ])
        for direction in [UISwipeGestureRecognizer.Direction.left,.right] {
            let gesture=UISwipeGestureRecognizer(target:self,action:#selector(swiped(_:)))
            gesture.direction=direction
            gesture.delegate=self
            gesture.cancelsTouchesInView=false
            view.addGestureRecognizer(gesture)
            swipes.append(gesture)
        }
        refresh()
    }
    func gestureRecognizer(_ gestureRecognizer:UIGestureRecognizer,shouldReceive touch:UITouch)->Bool {
        guard let view=container,panel==nil,actions != nil else { return false }
        let y=touch.location(in:view).y
        return y>view.bounds.height*0.25 && y<view.bounds.height*0.75
    }
    @objc private func swiped(_ gesture:UISwipeGestureRecognizer) {
        actions?.step(gesture.direction == .left ? 1 : -1)
    }
    private func toggle(){
        if let panel { panel.view.removeFromSuperview();self.panel=nil;return }
        guard let view=container else { return }
        let host=UIHostingController(rootView:AnyView(EmptyView()))
        panel=host
        host.view.backgroundColor=UIColor(red:0.02,green:0.06,blue:0.12,alpha:0.97)
        host.view.translatesAutoresizingMaskIntoConstraints=false
        view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.topAnchor.constraint(equalTo:bar.bottomAnchor,constant:4),
            host.view.trailingAnchor.constraint(equalTo:bar.trailingAnchor),
            host.view.widthAnchor.constraint(equalTo:view.widthAnchor,multiplier:0.56),
            host.view.bottomAnchor.constraint(equalTo:view.safeAreaLayoutGuide.bottomAnchor,constant:-8)
        ])
        refresh()
    }
    func refresh(){
        guard let view=container else { return }
        bar.isHidden=actions==nil
        guard let a=actions else {
            panel?.view.removeFromSuperview();panel=nil
            notice?.view.removeFromSuperview();notice=nil
            return
        }
        panel?.rootView=AnyView(ScrollView { StationList(stations:a.stations,current:a.current.id) { [weak self] station in
            self?.actions?.choose(station)
            self?.toggle()
        }})
        if a.showNotice {
            if notice==nil {
                let host=UIHostingController(rootView:AnyView(EmptyView()))
                notice=host
                host.view.backgroundColor = .clear
                host.view.isUserInteractionEnabled=false
                host.view.translatesAutoresizingMaskIntoConstraints=false
                view.addSubview(host.view)
                NSLayoutConstraint.activate([
                    host.view.leadingAnchor.constraint(equalTo:view.safeAreaLayoutGuide.leadingAnchor,constant:10),
                    host.view.topAnchor.constraint(equalTo:bar.topAnchor),
                    host.view.trailingAnchor.constraint(lessThanOrEqualTo:bar.leadingAnchor,constant:-6),
                    host.view.heightAnchor.constraint(equalToConstant:88)
                ])
                host.sizingOptions = .intrinsicContentSize
            }
            notice?.rootView=AnyView(StationNotice(station:a.current,programme:a.programme))
        }else{notice?.view.removeFromSuperview();notice=nil}
    }
    func remove(){
        for gesture in swipes { container?.removeGestureRecognizer(gesture) }
        swipes=[]
        bar.removeFromSuperview()
        bar.arrangedSubviews.forEach{$0.removeFromSuperview()}
        panel?.view.removeFromSuperview();panel=nil
        notice?.view.removeFromSuperview();notice=nil
        container=nil
    }
}
