import UIKit
import WebKit

/// Spotify shows its playlist search to everyone, but only as a page that draws itself. That page is opened beside the
/// app, where nobody sees it, and read there. Its pictures are left out, and it goes when it is not needed any more.
/// To the rules below only open.spotify.com itself is no third party, so the hosts its lists come from are named.
@MainActor
final class Finder: NSObject, WKNavigationDelegate {
    private var page: WKWebView?
    private var last: Task<[JSON],Never>?
    private var turn = 0, waiting = 0
    static let desktop = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15"
    private static let rules = #"""
    [{"trigger":{"url-filter":".*","load-type":["third-party"]},"action":{"type":"block"}},
     {"trigger":{"url-filter":"^https://[^/]*\\.spotify\\.com/"},"action":{"type":"ignore-previous-rules"}},
     {"trigger":{"url-filter":"^https://[^/]*spotifycdn\\.com/"},"action":{"type":"ignore-previous-rules"}},
     {"trigger":{"url-filter":"^https://[^/]*scdn\\.co/"},"action":{"type":"ignore-previous-rules"}},
     {"trigger":{"url-filter":".*","resource-type":["image","media","font"]},"action":{"type":"block"}}]
    """#

    /// What the search finds, or nothing when Spotify does not answer in time. One search follows the other; one that
    /// `yields` stops as soon as another waits.
    func playlists(_ query: String,yields: Bool,beside view: UIView) async -> [JSON] {
        let before = last
        waiting += 1
        let search = Task { () -> [JSON] in
            _ = await before?.value
            waiting -= 1
            return await find(query,yields,view)
        }
        last = search
        return await search.value
    }
    private func find(_ query: String,_ yields: Bool,_ view: UIView) async -> [JSON] {
        guard let script = (try? await engine("aftertone",["cmd":"finder","query":query]))?.value as? String,
              let words = query.addingPercentEncoding(withAllowedCharacters:.alphanumerics),
              let url = URL(string:"https://open.spotify.com/search/" + words + "/playlists") else { return [] }
        turn += 1
        let mine = turn
        defer {
            Task {
                try? await Task.sleep(nanoseconds:60_000_000_000)
                if turn == mine { close() }
            }
        }
        if page == nil { page = await open(url,view) }
        let start = Date()
        while let page, Date().timeIntervalSince(start) < 15, !(yields && waiting > 0) {
            if let found = try? await page.evaluateJavaScript(script) as? [JSON], !found.isEmpty { return found }
            try? await Task.sleep(nanoseconds:100_000_000)
        }
        if Date().timeIntervalSince(start) >= 15 { close() } // whatever it hangs on, the next search opens it anew
        return []
    }
    private func open(_ url: URL,_ view: UIView) async -> WKWebView {
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.preferredContentMode = .desktop
        config.mediaTypesRequiringUserActionForPlayback = .all
        if let rules = try? await WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"finder",encodedContentRuleList:Finder.rules) {
            config.userContentController.add(rules)
        }
        let page = WKWebView(frame:CGRect(x:-1200,y:0,width:1100,height:900),configuration:config)
        // As Safari does for "Request Desktop Website". The page for phones has no such search.
        page.customUserAgent = Finder.desktop
        page.navigationDelegate = self
        page.isUserInteractionEnabled = false
        page.accessibilityElementsHidden = true
        view.insertSubview(page,at:0)
        page.load(URLRequest(url:url))
        return page
    }
    private func close() {
        page?.removeFromSuperview()
        page = nil
    }
    func webView(_ webView: WKWebView,decidePolicyFor action: WKNavigationAction,decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url?.host == "open.spotify.com" ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView,didFailProvisionalNavigation navigation: WKNavigation!,withError error: Error) { close() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { close() }
}
