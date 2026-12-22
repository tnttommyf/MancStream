import XCTest
import WebKit

final class WatchTests: XCTestCase {
    @MainActor final class Bridge: NSObject, WKScriptMessageHandler {
        let ready = XCTestExpectation(description:"iOS Watch script loaded")
        func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
            if (message.body as? [String:Any])?["op"] as? String == "watchRestore" { ready.fulfill() }
        }
    }
    @MainActor func testWatchSearchAndRestore() async throws {
        let bridge=Bridge(), web=WKWebView(frame:CGRect(x:0,y:0,width:390,height:844))
        let file=try XCTUnwrap(Bundle.main.url(forResource:"WatchTogether",withExtension:"js"))
        let script=try String(contentsOf:file,encoding:.utf8)
        web.configuration.userContentController.add(bridge,name:"native")
        web.configuration.userContentController.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
        let folder=Bundle.main.resourceURL!.appendingPathComponent("Web")
        web.loadFileURL(folder.appendingPathComponent("index.html"),allowingReadAccessTo:folder)
        await fulfillment(of:[bridge.ready],timeout:30)
        let result=try await web.callAsyncJavaScript("""
        window.boot('{}')
        window.restoreWatch('')
        const movie=(id,name)=>({id,name,kind:'movies',group:'Film',meta:{}})
        window.library({selected:'p',sources:[{id:'p',name:'Test'}],items:[
          movie('1','Eden II (2024)'),movie('2','Eden (2024) Half-SBS'),
          movie('3','Eden (2024)'),movie('4','Eden (1998)'),movie('5','Eden (2024) 720p')]})
        go('settings',5)
        const field=document.querySelector('#watchQuery')
        field.value='Eden 2024'
        field.dispatchEvent(new Event('input',{bubbles:true}))
        const hits=Array.from(document.querySelectorAll('#watchTitle option')).slice(1).map(o=>o.value)
        window.restoreWatch(JSON.stringify({code:'492813',source:'inactive',until:Date.now()+420000}))
        await Promise.resolve()
        return [hits.join(','),document.querySelector('#invite').value,document.querySelector('#watchTime').textContent]
        """,arguments:[:],in:nil,in:.page)
        let values=try XCTUnwrap(result as? [String])
        XCTAssertEqual(values.first,"3,1")
        XCTAssertEqual(values.dropFirst().first,"492813")
        XCTAssertTrue(["7:00","6:59"].contains(values.last ?? ""))
    }
}
