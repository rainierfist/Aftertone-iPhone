import UIKit
import WebKit

/// Spotify shows its search to everyone, but only as a page that draws itself. That page is opened beside the
/// app, where nobody sees it, and read there. Its pictures are left out, but for the smallest covers, which say which
/// cover a song has, and it goes when it is not needed any more.
/// To the rules below only open.spotify.com itself is no third party, so the hosts its lists come from are named.
@MainActor
final class Finder: NSObject, WKNavigationDelegate {
    private var page: WKWebView?
    private var last: Task<[JSON],Never>?
    private var turn = 0, waiting = 0
    private var came = false // the site has begun to answer
    static let desktop = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15"
    private static let rules = #"""
    [{"trigger":{"url-filter":".*","load-type":["third-party"]},"action":{"type":"block"}},
     {"trigger":{"url-filter":"^https://[^/]*\\.spotify\\.com/"},"action":{"type":"ignore-previous-rules"}},
     {"trigger":{"url-filter":"^https://[^/]*spotifycdn\\.com/"},"action":{"type":"ignore-previous-rules"}},
     {"trigger":{"url-filter":"^https://[^/]*scdn\\.co/"},"action":{"type":"ignore-previous-rules"}},
     {"trigger":{"url-filter":".*","resource-type":["image","media","font"]},"action":{"type":"block"}},
     {"trigger":{"url-filter":"/image/ab67616d00004851"},"action":{"type":"ignore-previous-rules"}}]
    """#

    /// What the search finds, or nothing when Spotify does not answer in time. One search follows the other; one that
    /// `yields` stops as soon as another waits. Nothing gives way to one that can be done `later`.
    func find(_ query: String,kind: String,yields: Bool,later: Bool = false,beside view: UIView) async -> [JSON] {
        let before = last
        if !later { waiting += 1 }
        let search = Task { () -> [JSON] in
            _ = await before?.value
            if !later { waiting -= 1 }
            return yields && waiting > 0 ? [] : await read(query,kind,yields,view)
        }
        last = search
        return await search.value
    }
    /// Opens the page ahead of a search, so that the first one does not wait for it.
    func ready(beside view: UIView) {
        let before = last
        last = Task { () -> [JSON] in
            _ = await before?.value
            if page == nil { page = await open(URL(string:"https://open.spotify.com/search")!,view) }
            rest()
            return []
        }
    }
    /// The page goes when nothing was asked of it for a minute.
    private func rest() {
        turn += 1
        let mine = turn
        Task {
            try? await Task.sleep(nanoseconds:60_000_000_000)
            if turn == mine { close() }
        }
    }
    private func read(_ query: String,_ kind: String,_ yields: Bool,_ view: UIView) async -> [JSON] {
        guard let script = (try? await engine("aftertone",["cmd":"finder","query":query,"kind":kind]))?.value as? String,
              let words = query.addingPercentEncoding(withAllowedCharacters:.alphanumerics),
              let url = URL(string:"https://open.spotify.com/" + (["releases","videos"].contains(kind) ? "artist/" + words : "search/" + words + (["all":"","songs":"/tracks"][kind] ?? "/" + kind))) else { return [] }
        turn += 1 // not while it is being read
        defer { rest() }
        if page == nil { page = await open(url,view) }
        let start = Date()
        var fresh = false
        while let now = page, Date().timeIntervalSince(start) < 15, !(yields && waiting > 0) {
            // A connection kept from earlier can be dead without anyone knowing, and iOS waits on it for a minute.
            if !came && !fresh && Date().timeIntervalSince(start) > 5 {
                fresh = true
                close()
                page = await open(url,view,fresh:true)
                continue
            }
            if came, let found = try? await now.evaluateJavaScript(script) as? [JSON], !found.isEmpty { return found }
            try? await Task.sleep(nanoseconds:40_000_000)
        }
        if Date().timeIntervalSince(start) >= 15 { close() } // whatever it hangs on, the next search opens it anew
        return []
    }
    private func open(_ url: URL,_ view: UIView,fresh: Bool = false) async -> WKWebView {
        let config = WKWebViewConfiguration()
        if fresh { config.websiteDataStore = .nonPersistent() } // it shares no connections with the usual one
        came = false
        config.defaultWebpagePreferences.preferredContentMode = .desktop
        config.mediaTypesRequiringUserActionForPlayback = .all
        if let rules = try? await WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"finder",encodedContentRuleList:Finder.rules) {
            config.userContentController.add(rules)
        }
        if let note = (try? await engine("aftertone",["cmd":"finder","query":"","kind":"answered"]))?.value as? String {
            config.userContentController.addUserScript(WKUserScript(source:note,injectionTime:.atDocumentStart,forMainFrameOnly:true))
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
        page?.navigationDelegate = nil
        page?.removeFromSuperview()
        page = nil
    }
    func webView(_ webView: WKWebView,decidePolicyFor action: WKNavigationAction,decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        // Plain "allow" first offers the address to other apps: an installed Spotify could open, and at times iOS never
        // answers. This is WebKit's "allow without trying app links", which has no name in Swift.
        let here = WKNavigationActionPolicy(rawValue:WKNavigationActionPolicy.allow.rawValue + 2) ?? .allow
        decisionHandler(action.request.url?.host == "open.spotify.com" ? here : .cancel)
    }
    func webView(_ webView: WKWebView,didCommit navigation: WKNavigation!) { came = true }
    func webView(_ webView: WKWebView,didFailProvisionalNavigation navigation: WKNavigation!,withError error: Error) { close() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { close() }
}
