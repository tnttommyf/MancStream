import SwiftUI
import WebKit

// Isolate the hosted library and its cookies from the local IPTV message bridge.
struct AudioLibrary: View, Identifiable {
    let id = UUID()
    let url: URL
    @Environment(\.dismiss) private var dismiss
    static func allowed(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == "mancstream.tnttommy-f.workers.dev" &&
        url.port == nil && url.user == nil && ["/audio", "/books"].contains(url.path)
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

private struct AudioPortal: UIViewRepresentable {
    let url: URL
    final class Guard: NSObject, WKNavigationDelegate, WKUIDelegate {
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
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
        let browser = WKWebView(frame:.zero,configuration:config)
        browser.navigationDelegate = context.coordinator
        browser.uiDelegate = context.coordinator
        browser.load(URLRequest(url:url))
        return browser
    }
    func updateUIView(_ uiView: WKWebView,context: Context) {}
}
