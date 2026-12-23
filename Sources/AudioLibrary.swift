import SwiftUI
import WebKit
import AuthenticationServices

// Isolate the hosted library and its cookies from the local IPTV message bridge.
struct AudioLibrary: View, Identifiable {
    let id = UUID()
    let url: URL
    @Environment(\.dismiss) private var dismiss
    static func allowed(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == "mancstream.tnttommy-f.workers.dev" &&
        url.port == nil && url.user == nil && ["/audio", "/books", "/youtube"].contains(url.path)
    }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button { dismiss() } label: {
                    Image(systemName: "xmark.circle").font(.title2).frame(width: 44,height: 44)
                }.accessibilityLabel(url.query?.contains("lang=de") == true ? "Schließen" : "Close")
                Spacer()
            }.padding(.horizontal,8)
            AudioPortal(url:url)
        }.background(Color.black).foregroundStyle(.white)
    }
}

struct AudioPortal: UIViewRepresentable {
    let url: URL
    @MainActor final class Guard: NSObject, WKNavigationDelegate, WKUIDelegate, ASWebAuthenticationPresentationContextProviding, WKDownloadDelegate {
        private var login: ASWebAuthenticationSession?
        private weak var browser: WKWebView?
        private var downloads = [ObjectIdentifier:URL]()
        func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
            browser?.window ?? ASPresentationAnchor()
        }
        func authenticate(_ url: URL, in web: WKWebView) {
            guard login == nil else { return }
            browser = web
            let session = ASWebAuthenticationSession(url:url,callbackURLScheme:"mancstreamyt") { [weak self,weak web] callback,_ in
                DispatchQueue.main.async {
                    self?.login = nil
                    guard web?.url?.path == "/youtube" else { return }
                    web?.callAsyncJavaScript("return window.youtubeReturn(result)",arguments:["result":callback?.absoluteString ?? ""],in:nil,in:.page,completionHandler:nil)
                }
            }
            session.presentationContextProvider = self
            login = session
            if !session.start() { login=nil; web.evaluateJavaScript("window.youtubeReturn('')") }
        }
        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            browser=webView
            download.delegate=self
        }
        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
            let folder=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            do {
                try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
                let file=folder.appendingPathComponent((suggestedFilename as NSString).lastPathComponent)
                downloads[ObjectIdentifier(download)]=file
                completionHandler(file)
            } catch {completionHandler(nil)}
        }
        func downloadDidFinish(_ download: WKDownload) {
            guard let file=downloads.removeValue(forKey:ObjectIdentifier(download)),var host=browser?.window?.rootViewController else {return}
            while let next=host.presentedViewController { host=next }
            host.present(UIDocumentPickerViewController(forExporting:[file],asCopy:true),animated:true)
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if let url=action.request.url, url.scheme=="https", url.port==nil {
                if webView.url?.path=="/youtube" {
                    if action.targetFrame?.isMainFrame==false && ["www.youtube-nocookie.com","www.youtube.com"].contains(url.host ?? "") {
                        decisionHandler(.allow);return
                    }
                    if action.sourceFrame.isMainFrame && url.host=="accounts.google.com" && url.path=="/o/oauth2/v2/auth" {
                        decisionHandler(.cancel);authenticate(url,in:webView);return
                    }
                    if action.navigationType == .linkActivated && ["www.youtube.com","youtu.be"].contains(url.host ?? "") {
                        decisionHandler(.cancel);UIApplication.shared.open(url);return
                    }
                }
                if ["/audio","/books"].contains(webView.url?.path ?? "") && url.host==webView.url?.host && url.path.hasPrefix("/api/file/") && url.query=="download=1" {
                    decisionHandler(.download);return
                }
            }
            decisionHandler(action.request.url.map(AudioLibrary.allowed) == true ? .allow : .cancel)
        }
        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            guard var host = webView.window?.rootViewController else { completionHandler(false); return }
            while let next = host.presentedViewController { host = next }
            let alert = UIAlertController(title: "MancStream",message: message,preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel",style: .cancel){ _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title: "OK",style: .default){ _ in completionHandler(true) })
            host.present(alert, animated: true)
        }
    }
    func makeCoordinator() -> Guard { Guard() }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        // The translucent embedded shelves already have the main artwork behind them.
        if AudioLibrary.allowed(url),
           let value = URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems?.first(where:{$0.name=="cover"})?.value,
           let cover = Int(value), (11...9999).contains(cover),
           let web = Bundle.main.resourceURL?.appendingPathComponent("Web"),
           var css = try? String(contentsOf:web.appendingPathComponent("metallic.css"),encoding:.utf8) {
            if cover>=16 {css+="body[data-full]{--rim:var(--accent);--glass:var(--base);--shine:var(--accent);--glassTop:var(--glow)}"}
            if url.path == "/youtube", let data = try? Data(contentsOf:web.appendingPathComponent("full-\(cover).jpg")) {
                css += "body[data-full]{--artwork:url(data:image/jpeg;base64,\(data.base64EncodedString()))}"
            }
            if let encoded = try? JSONEncoder().encode(css), let literal = String(data:encoded,encoding:.utf8) {
                let source = """
                if(location.origin==='https://mancstream.tnttommy-f.workers.dev'){
                  document.body.dataset.full='\(cover)'
                  const style=document.createElement('style')
                  style.textContent=\(literal)
                  document.head.appendChild(style)
                }
                """
                config.userContentController.addUserScript(WKUserScript(source:source,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
            }
        }
        let browser = WKWebView(frame:.zero,configuration:config)
        if url.path != "/youtube" {
            browser.isOpaque=false
            browser.backgroundColor = .clear
            browser.scrollView.backgroundColor = .clear
            browser.scrollView.contentInsetAdjustmentBehavior = .never
        }
        browser.navigationDelegate = context.coordinator
        browser.uiDelegate = context.coordinator
        browser.load(URLRequest(url:url))
        return browser
    }
    func updateUIView(_ uiView: WKWebView,context: Context) {}
}
