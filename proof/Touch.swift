// The whole app in the simulator, touched as a finger does. What it finds goes to ASK/out.txt, pictures beside it.
import XCTest

final class Touch: XCTestCase {
    let dir = "/tmp/ask", app = XCUIApplication()
    let screen = XCUIApplication(bundleIdentifier:"com.apple.springboard") // asked for places on the screen, since the app itself takes long to describe
    let began = Date()
    var stuck = 0
    func say(_ s: String) {
        let file = FileHandle(forWritingAtPath:dir + "/out.txt")!
        file.seekToEndOfFile(); file.write(Data((String(format:"%4.0f  ",Date().timeIntervalSince(began)) + s + "\n").utf8)); try? file.close()
    }
    func expect(_ ok: Bool,_ what: String) { say((ok ? "ok      " : "FAILED  ") + what) }
    @discardableResult func ask(_ js: String,_ limit: Double = 25) -> Any? {
        let said = dir + "/said.json"
        try? FileManager.default.removeItem(atPath:said)
        try! js.write(toFile:dir + "/ask.js",atomically:true,encoding:.utf8)
        let end = Date().addingTimeInterval(limit)
        while Date() < end {
            if let d = FileManager.default.contents(atPath:said), let o = try? JSONSerialization.jsonObject(with:d) as? [String:Any] {
                if let e = o["said"] as? String, e.hasPrefix("ERROR") { say("        " + e.prefix(300)) }
                return o["said"]
            }
            usleep(20_000)
        }
        say("        no answer to " + js.prefix(80))
        if stuck < 2 { stuck += 1; try? "\(stuck)".write(toFile:dir + "/sampleme",atomically:true,encoding:.utf8); sleep(12) } // whole.yml writes down what every thread does
        return nil
    }
    func number(_ js: String) -> Double { (ask(js) as? NSNumber)?.doubleValue ?? -1 }
    func until(_ js: String,_ limit: Double) -> Double? {
        let start = Date()
        while Date().timeIntervalSince(start) < limit {
            if (ask("return !!(" + js + ")") as? NSNumber)?.boolValue == true { return Date().timeIntervalSince(start) }
            usleep(100_000)
        }
        return nil
    }
    func at(_ x: Double,_ y: Double) -> XCUICoordinate { screen.coordinate(withNormalizedOffset:.zero).withOffset(CGVector(dx:x,dy:y)) }
    func drag(_ x: Double,_ y: Double,_ dx: Double,_ dy: Double,_ speed: XCUIGestureVelocity = 250) {
        at(x,y).press(forDuration:0.02,thenDragTo:at(x + dx,y + dy),withVelocity:speed,thenHoldForDuration:0.05)
    }
    func shot(_ name: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to:URL(fileURLWithPath:dir + "/" + name + ".png")) }

    /// XCTest waits before each touch until nothing moves any more. The 3D player always does.
    func hurry() {
        guard let kind = NSClassFromString("XCUIApplicationProcess") else { return say("no XCUIApplicationProcess") }
        let nothing: @convention(block) (AnyObject,Bool,Bool) -> Void = { _,_,_ in }
        for name in ["waitForQuiescenceIncludingAnimationsIdle:","waitForQuiescenceIncludingAnimationsIdle:isPreEvent:"] {
            if let method = class_getInstanceMethod(kind,NSSelectorFromString(name)) { method_setImplementation(method,imp_implementationWithBlock(nothing)); say("        no " + name) }
        }
    }

    /// Playlists straight from the app's own search.
    func playlists(_ queries: [String]) {
        for query in queries {
            let got = ask("""
            const t = performance.now(), out = []
            for (let i = 0; i < 3; i++) {
              const lists = await webkit.messageHandlers.aftertone.postMessage(JSON.stringify({cmd:'playlists',args:{query:'\(query)',yields:true}}))
              const rank = lists.map((c)=>(c.official ? 1e12 : 0) + (c.saves ?? 0))
              out.push(`${lists.length} at ${Math.round(performance.now()-t)} ms, ${lists.filter((c)=>c.official).length} official, ordered ${rank.every((v,i)=>!i || v <= rank[i-1])}, without a cover ${lists.filter((c)=>!c.art).length}: ${lists.slice(0,3).map((c)=>c.title+' '+(c.saves ?? '')).join(' / ')}`)
              if (lists.length >= 20) break
            }
            return out.join('\\n        ')
            """,80) as? String ?? "nothing"
            expect(!got.hasPrefix("0 at") && got.contains("ordered true") && !got.contains("ordered false") && got.contains("cover 0"),query + ": " + got)
            if !got.contains("30 at") { say("        " + (ask("FINDER") as? String ?? "")) }
        }
    }

    /// The songs of a search as Spotify lists them, on top of what the app found itself.
    func official(_ queries: [(String,String,String)]) {
        for (query,title,album) in queries {
            let got = ask("""
            const say = (cmd,args) => webkit.messageHandlers.aftertone.postMessage(JSON.stringify({cmd,args})), t = performance.now()
            const [found,rows] = await Promise.all([say('aftertone',{cmd:'search',query:'\(query)'}),say('official',{query:'\(query)'})])
            const at = Math.round(performance.now()-t)
            if (!rows.length) return 'no rows after ' + at + ' ms'
            const {tracks} = await say('aftertone',{cmd:'settle',query:'\(query)',rows,tracks:found.tracks})
            const one = tracks.findIndex((t)=>t.title === '\(title)' && t.album === '\(album)')
            return `${one === 0 ? 'right' : 'WRONG'}: ${rows.length} rows at ${at} ms, settled at ${Math.round(performance.now()-t)} ms, found ${one}; ${tracks.slice(0,3).map((t)=>[t.title,t.artist,t.album,Math.round(t.duration),t.art.slice(8,40)].join(' | ')).join(' / ')}; artists ${found.artists.map((a)=>a.title).join(', ')}`
            """,60) as? String ?? "nothing"
            expect(got.hasPrefix("right"),query + ": " + got)
            if !got.hasPrefix("right") { say("        " + (ask("FINDER") as? String ?? "")) }
        }
    }

    /// Covers and albums as released: one that has a frame in the catalogue, and a song filed under a single.
    func covers() {
        ask("await go('Search'); return 1"); sleep(1); ask("type('format masa depan dewa 19'); return 1"); sleep(4)
        ask("[...document.querySelectorAll('.pill')].find((b)=>b.innerText.trim()==='Albums')?.click(); return 1")
        let list = "[...document.querySelectorAll('.pageView:not([hidden]):not(.left) article')].filter((a)=>a.checkVisibility())"
        let whole = until("(()=>{ const all = \(list); return all.length > 3 && /format masa depan/i.test(all.map((a)=>a.innerText).join()) && all.slice(0,8).every((a)=>/scdn|spotifycdn/.test(a.querySelector('img')?.src)) })()",25)
        expect(whole != nil,"the albums have the cover they came out with after \(whole ?? -1) s: \(ask("return \(list).slice(0,4).map((a)=>a.innerText.replace(/\\s+/g,' ') + ' ' + a.querySelector('img')?.src.slice(8,34)).join(' / ')") ?? "")"); shot("covers")
        let moved = ask("""
        const say = (cmd,args) => webkit.messageHandlers.aftertone.postMessage(JSON.stringify({cmd,args}))
        const track = {id:'dz:1',title:'Aku Milikmu',artist:'Dewa 19',album:'Aku Milikmu',albumId:null,artistId:null,duration:333,art:'',explicit:false}
        const rows = await say('official',{query:'Aku Milikmu Dewa 19',later:true}), now = rows.length ? await say('aftertone',{cmd:'release',track,rows}) : null
        return rows.length + ' rows, ' + now?.album + ' ' + now?.albumUrl + ' ' + now?.art
        """,40) as? String ?? "nothing"
        expect(moved.contains("Format Masa Depan https") && (moved.contains("scdn") || moved.contains("spotifycdn")),"its song moves to the album: " + moved)
        ask("await go('Home'); return 1"); sleep(2)
    }

    var top = "" // the artist above the last search
    /// A search and an artist nobody chose beforehand: every song, cover, artist and album on show is the official one.
    func everything(_ query: String,_ name: String) {
        let page = "document.querySelector('.pageView:not([hidden]):not(.left)')"
        let other = "[...\(page).querySelectorAll('img')].filter((i)=>/dzcdn|ytimg|googleusercontent|sndcdn|mzstatic/.test(i.src) && !i.closest('.back,.film,[inert]') && i.checkVisibility()).map((i)=>i.closest('li,article,button')?.innerText.trim().replace(/\\s+/g,' ').slice(0,60) + ' ' + i.src.slice(8,30))"
        ask("await go('Search'); return 1"); sleep(1); ask("window.fine = null; type('\(query)'); return 1")
        let quick = until("\(page).querySelectorAll('ol li').length > 4",20)
        // For two seconds without a break, since the rows of the search before are still there at first.
        let whole = until("\(page).querySelectorAll('ol li').length > 9 && !\(other).length ? performance.now() - (window.fine ??= performance.now()) > 2000 : window.fine = null",75)
        expect(whole != nil,"\(query): songs after \(quick ?? -1) s, all official after \(whole ?? -1) s; \(ask("return \(page).querySelectorAll('ol li').length + ' songs, others: ' + JSON.stringify(\(other))") ?? "")"); shot("s-" + query.split(separator:" ")[0])
        top = ask("return \(page).querySelector('.star strong')?.innerText ?? ''") as? String ?? ""
        // Pictures that do not come: whether the address answers over the connections that were kept, and over new ones.
        let blank = ask("return [...\(page).querySelectorAll('img')].filter((i)=>i.checkVisibility() && !i.naturalWidth && i.getBoundingClientRect().top < innerHeight && i.getBoundingClientRect().left < innerWidth).map((i)=>i.src)") as? [String] ?? []
        if !blank.isEmpty { say("        \(blank.count) pictures are not there yet, such as \(blank[0]); \(ask("NET",70) ?? "")"); sleep(5); say("        \(ask("return [...\(page).querySelectorAll('img')].filter((i)=>i.checkVisibility() && !i.naturalWidth && i.getBoundingClientRect().top < innerHeight && i.getBoundingClientRect().left < innerWidth).length") ?? "") of them 5 s later") }
        if whole == nil { say("        " + (ask("FINDER") as? String ?? "")) }
        ask("type('\(name)'); return 1"); _ = until("\(page).querySelector('.star .who strong')?.innerText.toLowerCase() === '\(name)'",20); sleep(2)
        ask("\(page).querySelector('.star .who').click(); return 1")
        let there = until("/monthly listeners/i.test(\(page).querySelector('dl')?.innerText) && \(page).querySelectorAll('ol li').length > 4",25); sleep(1); shot("a-" + name.split(separator:" ")[0])
        expect(there != nil,"\(name): the page after \(there ?? -1) s: \(ask("return \(page).querySelector('dl')?.innerText.replace(/\\s+/g,' ') + ', headings ' + [...\(page).querySelectorAll('h2')].map((h)=>h.innerText).join(', ')") ?? "")")
        let row = "[...\(page).querySelectorAll('section')].find((s)=>s.querySelector('h2')?.innerText.toLowerCase() === 'music videos')"
        ask("\(row)?.scrollIntoView({block:'center'}); return 1")
        let seen = "[...\(row).querySelectorAll('article')].slice(0,3)"
        let pictures = until("\(row) && \(seen).every((a)=>a.querySelector('img')?.naturalWidth > 0)",25); sleep(1); shot("v-" + name.split(separator:" ")[0])
        expect(pictures != nil,"\(name): every video has its picture after \(pictures ?? -1) s: \(ask("return \(seen).map((a)=>a.innerText.trim().split('\\n')[0] + ' ' + (a.querySelector('img')?.src ?? 'none').slice(0,40)).join(' / ')") ?? "")")
        ask("await go('See discography'); return 1"); sleep(4)
        let all = until("!\(other).length",10)
        expect(all != nil,"\(name): \(ask("return \(page).querySelectorAll('section ul li').length + ' releases, others: ' + JSON.stringify(\(other))") ?? "")")
        ask("\(page).querySelectorAll('section ul li button')[1].click(); return 1"); sleep(1)
        let album = until("\(page).querySelectorAll('ol li').length > 0 && !\(other).length",20)
        expect(album != nil,"\(name): an album after \(album ?? -1) s: \(ask("return \(page).querySelector('h1')?.innerText + ', ' + \(page).querySelectorAll('ol li').length + ' songs, others: ' + JSON.stringify(\(other))") ?? "")"); shot("b-" + name.split(separator:" ")[0])
    }

    func testApp() throws {
        hurry(); continueAfterFailure = true
        app.launchEnvironment["ASK"] = dir
        app.launch()
        let started = until("document.querySelector('.deck canvas')",60)
        say("the page is there after \(started ?? -1) s"); sleep(5)
        ask("""
        window.held = 0; window.touched = []
        const was = HTMLElement.prototype.setPointerCapture
        HTMLElement.prototype.setPointerCapture = function(id) { if (this.matches('.deck')) held++; return was.call(this,id) }
        addEventListener('pointerdown',(e)=>touched.push([Math.round(e.clientX),Math.round(e.clientY)]),true)
        window.err = []; addEventListener('error',(e)=>err.push(e.message)); addEventListener('unhandledrejection',(e)=>err.push(String(e.reason)))
        // A page opens two frames after its button. On a machine that draws nothing for seconds, what is typed meanwhile would come first.
        window.go = async (name) => { [...document.querySelectorAll('button')].find((b)=>b.offsetParent && (b.getAttribute('aria-label') === name || b.innerText.trim() === name))?.click(); for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame) }
        window.type = (text) => { const f = document.getElementById('search'); f.value = text; f.dispatchEvent(new Event('input',{bubbles:true})) }
        return 1
        """)
        shot("home")

        say("        it is \(Date())")
        playlists(["travis scott","dewa 19"])
        official([("aku milikmu","Aku Milikmu","Format Masa Depan"),("sicko mode","SICKO MODE","ASTROWORLD")])
        covers()
        everything("fake plastic trees","radiohead")
        ask("await go('Home'); return 1"); sleep(2)
        // 1. Home beside the 3D player.
        let box = ask("const b = document.querySelector('.deck').getBoundingClientRect(); return [b.left,b.top,b.width,b.height,innerWidth,innerHeight]") as? [Double] ?? []
        say("        player \(box)")
        guard box.count == 6 else { return }
        let middle = box[1] + box[3] / 2, wide = box[4]
        say("        \(number("let n = 0; const t = performance.now(); await new Promise((r)=>{ const f = ()=>{ n++; performance.now() - t < 2000 ? requestAnimationFrame(f) : r() }; f() }); return n / 2")) pictures a second")
        ask("for (const k of ['pointerdown','pointerup','pointercancel']) addEventListener(k,(e)=>touched.push(k.slice(7) + ' ' + Math.round(performance.now() - began)),true); document.querySelector('main').addEventListener('scroll',()=>{ if (!scrolled) { scrolled = 1; touched.push('scrolls ' + Math.round(performance.now() - began)) } }); return 1")
        for (name,x,home) in [("left edge",8.0,true),("right side",wide - 24,true),("the text below",wide / 2,true),("the player itself",wide / 2,false)] {
            var went = 0.0, held = 0.0, tries = 0
            // The machine is slow at times, and a finger that is gone before the page answered moves nothing.
            while tries == 0 || (home && went < 60 && held == 0 && tries < 3) {
                ask("document.querySelector('main').scrollTo(0,0); return 1"); usleep(600_000); ask("held = 0; touched = []; window.scrolled = 0; window.began = performance.now(); return 1")
                drag(x,name.hasSuffix("below") ? box[1] + box[3] + 60 : middle,0,-160); usleep(700_000)
                went = number("return document.querySelector('main').scrollTop"); held = number("return held"); tries += 1
            }
            expect(home ? went > 60 && held == 0 : went < 2 && held == 1,"a finger at \(name): Home moved \(Int(went)) px at try \(tries), the 3D player \(held > 0 ? "turned" : "stayed"), touched \(ask("return JSON.stringify(touched)") ?? "")")
        }
        ask("document.querySelector('main').scrollTo(0,0); return 1")

        // 2. The lock screen, song by song.
        ask("await go('Search'); return 1"); sleep(2); ask("type('travis scott sirens'); return 1")
        _ = until("[...document.querySelectorAll('.pageView:not([hidden]):not(.left) li button.main')].some((e)=>/sirens/i.test(e.innerText))",20); sleep(1)
        ask("[...document.querySelectorAll('.pageView:not([hidden]):not(.left) li button.main')].find((e)=>/sirens/i.test(e.innerText)).click(); return 1")
        for i in 1...3 {
            sleep(6)
            say("        lock screen \(i): \(ask("LOCK lock\(i)") ?? "nothing"), the page plays \(ask("return document.querySelector('section.phone h1, .bar strong, footer strong')?.innerText ?? ''") ?? "")")
            if i < 3 { ask("await go('Next'); return 1"); usleep(150_000); say("        right after the change: \(ask("LOCK change\(i)") ?? "nothing")") }
        }
        ask("[...document.querySelectorAll('.pageView:not([hidden]):not(.left) li button.main')].find((e)=>/sirens/i.test(e.innerText)).click(); return 1"); sleep(3)
        ask("await go('Open player'); return 1"); sleep(3); shot("player")

        // 3. The slider: how far the colour is from the finger, at every picture drawn.
        let wave = ask("const b = document.querySelector('section.phone .wave').getBoundingClientRect(); return [b.left,b.top,b.width,b.height]") as? [Double] ?? []
        say("        slider \(wave)")
        if wave.count == 4 {
            ask("""
            window.finger = null; window.rows = []
            const w = document.querySelector('section.phone .wave')
            for (const kind of ['pointerdown','pointermove']) addEventListener(kind,(e)=>{ finger = e.clientX; if (!rows.length) look() },true)
            addEventListener('pointerup',()=>finger = null,true)
            const edge = ()=>{ const b = w.getBoundingClientRect(), cut = parseFloat(getComputedStyle(w.querySelector('.done')).clipPath.match(/inset\\(0px ([\\d.]+)%/)?.[1] ?? 0); return b.left + b.width * (1 - cut / 100) }
            function look() { rows.push([Math.round(performance.now()),finger,edge()]); if (rows.length < 900) requestAnimationFrame(look) }
            return 1
            """)
            let y = wave[1] + wave[3] / 2, from = wave[0] + wave[2] * 0.2, to = wave[0] + wave[2] * 0.7
            // At times the simulator draws too few pictures meanwhile to tell anything. Then it is pulled once more.
            var said: [String:Any] = [:]
            for _ in 1...4 where ((said["pictures"] as? NSNumber)?.intValue ?? 0) <= 5 {
            ask("rows = []; finger = null; return 1")
            drag(from,y,to - from,0,200); usleep(1_800_000)
            said = ask("""
            const held = rows.filter((r)=>r[1] !== null), after = rows.slice(rows.findLastIndex((r)=>r[1] !== null) + 1)
            const far = held.slice(2).map((r)=>Math.abs(r[1]-r[2]))
            if (!far.length) return {pictures:0,rows:rows.length}
            return {pictures:held.length,worst:Math.max(...far),mean:far.reduce((a,b)=>a+b,0)/far.length,back:Math.max(0,...after.map((r)=>\(to)-r[2])),time:document.querySelector('section.phone .times span').innerText}
            """) as? [String:Any] ?? [:]
            if ((said["pictures"] as? NSNumber)?.intValue ?? 0) <= 5 { say("        too few pictures: \(said)") }
            }
            func n(_ k: String) -> Double { (said[k] as? NSNumber)?.doubleValue ?? 999 }
            expect(n("pictures") > 5 && n("worst") < 14 && n("back") < 8,"the slider: \(said)")
        }

        // After the pull the song goes on from there. What it waits for is written down, and how the network is.
        var heard: [Double] = []
        for _ in 1...20 {
            let song = ask("SONG") as? [String:Any] ?? [:]; heard.append((song["at"] as? NSNumber)?.doubleValue ?? -1)
            if heard.count > 2 && heard.last! > heard.first! { break }
            say("        \(song.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value)" }.joined(separator:", "))"); sleep(1)
        }
        expect(heard.last! != heard.first! && heard.count < 8,"the song goes on after it was pulled: \(heard)")
        if heard.count >= 8 { say("        \(ask("NET",60) ?? "")") }

        // 4. The lyrics.
        ask("await go('Lyrics'); return 1")
        let flying = until("document.querySelector('section.phone .sky canvas.threads')",25); sleep(2)
        let clock = "document.querySelector('section.phone .times span').innerText.split(':').reduce((a,b)=>a*60 + +b,0)"
        let from = number("return \(clock)"), drawn = number("let n = 0; const t = performance.now(); await new Promise((r)=>{ const f = ()=>{ n++; performance.now() - t < 4000 ? requestAnimationFrame(f) : r() }; f() }); return n / 4"); shot("motion1")
        sleep(3); shot("motion2"); let to = number("return \(clock)")
        let room = ask("const c = document.querySelector('.sky canvas.threads'), w = document.querySelector('.sky .room').getBoundingClientRect(), t = document.querySelector('section.phone .title').getBoundingClientRect(); return [c.width,c.height,w.bottom <= t.top,(c.getContext('webgl2')?.isContextLost()) === false]") ?? ""
        let lock = ask("LOCK motion") as? [String:Any] ?? [:]
        expect(flying != nil && (to > from || to < 15) && (lock["rate"] as? NSNumber)?.doubleValue == 1 && lock["art"] as? String != "none","lyrics in motion after \(flying ?? -1) s, \(drawn) pictures a second, the song went from \(from) to \(to) s, canvas \(room), lock screen \(lock)")
        ask("await go('Normal'); return 1"); sleep(1)
        _ = until("document.querySelector('section.phone .lyrics .scroll button')",25); sleep(1); shot("lyrics")
        let sheet = "const s = document.querySelector('section.phone .lyrics .scroll'); "
        let area = ask(sheet + "const b = s.getBoundingClientRect(); return [b.left,b.top,b.width,b.height,s.scrollWidth-s.clientWidth,s.querySelectorAll('button').length]") as? [Double] ?? []
        say("        lyrics \(area)")
        if area.count == 6 {
            ask(sheet + "window.side = 0; const look = ()=>{ side = Math.max(side,Math.abs(s.scrollLeft),Math.abs(scrollX),Math.abs(s.getBoundingClientRect().left-\(area[0]))); if (!window.enough) requestAnimationFrame(look) }; look(); return 1")
            let y = area[1] + area[3] / 2
            drag(area[0] + area[2] - 40,y,-220,6); drag(area[0] + 60,y,220,6); usleep(500_000)
            let side = number("return side")
            expect(area[4] <= 0 && side < 1,"pulled left and right the lyrics moved \(side) px sideways, \(area[4]) px too wide")
            // They go back to the line being sung by themselves, so the furthest they got counts.
            var far = 0.0
            for _ in 1...3 where far < 60 {
                ask(sheet + "window.enough = 1; window.top0 = s.scrollTop; window.far = 0; window.upto = performance.now() + 60000; const see = ()=>{ far = Math.max(far,Math.abs(s.scrollTop-top0)); if (performance.now() < upto) requestAnimationFrame(see) }; see(); return 1")
                drag(wide / 2,y,4,-150); usleep(500_000)
                far = number("upto = 0; return far")
            }
            expect(far > 60,"pulled up they still scroll: \(Int(far)) px")
            shot("lyrics2")
        }
        // 5. The song's video and its cards, and how large the iPhone's own player takes it.
        ask("await go('Motion'); await go('Video'); return 1")
        let video = until("document.querySelector('section.phone .video .go') && document.querySelector('section.phone .video .film img')?.naturalWidth",25), cards = until("document.querySelector('section.phone .facts')?.innerText.length > 30",15); sleep(1); shot("video")
        expect(video != nil && cards != nil,"the video has its picture after \(video ?? -1) s and its cards after \(cards ?? -1) s: \(ask("return document.querySelector('section.phone .facts')?.innerText.replace(/\\s+/g,' ').slice(0,160)") ?? "")")
        for (wifi,tall) in [(480.0,480.0),(720,720),(1080,1080),(2160,1080)] {
            let said = ask("try { return await webkit.messageHandlers.aftertone.postMessage(JSON.stringify({cmd:'watch',args:{videoId:'dQw4w9WgXcQ',wifi:\(wifi),cellular:480}})) } catch (e) { return String(e) }",20) ?? "nothing"
            sleep(5); let film = ask("FILM") as? [String:Any] ?? [:]; if wifi == 480 { shot("film") }
            expect((film["tall"] as? NSNumber)?.doubleValue == tall && (film["rate"] as? NSNumber)?.doubleValue == 1 && ((film["at"] as? NSNumber)?.doubleValue ?? 0) > 1,"a video for \(Int(wifi)) lines: \(film), opened \(said)")
            ask("SHUT"); sleep(1)
        }
        ask("await go('Video'); await go('Close player'); return 1"); sleep(1)
        // 6. The equalizer: heard at once, kept only when saved.
        ask("await go('Library'); return 1"); sleep(2)
        ask("[...document.querySelectorAll('.pageView:not([hidden]):not(.left) button.row')].find((b)=>/^Settings/.test(b.innerText.trim())).click(); return 1"); sleep(2)
        let eq = "JSON.stringify(Object.entries((await webkit.messageHandlers.aftertone.postMessage(JSON.stringify({cmd:'library',args:{}}))).library.eq ?? {}).sort())"
        ask("document.querySelector('[role=slider][aria-orientation=vertical]').scrollIntoView({block:'center'}); return 1"); sleep(1)
        let slot = ask("const b = document.querySelector('[role=slider][aria-orientation=vertical]').getBoundingClientRect(); return [b.left + b.width / 2,b.top,b.height,+document.querySelector('[role=slider][aria-orientation=vertical]').getAttribute('aria-valuenow')]") as? [Double] ?? [0,0,0,0]
        let before = ask("return \(eq)") as? String ?? "?"
        drag(slot[0],slot[1] + slot[2] * 0.6,0,-slot[2] * 0.4); sleep(1); shot("equalizer")
        let tuned = ask("return \(eq)") as? String ?? "?", keep = number("return document.querySelector('.keep') ? 1 : 0"), high = number("return +document.querySelector('[role=slider][aria-orientation=vertical]').getAttribute('aria-valuenow')")
        ask("[...document.querySelectorAll('.keep .pill.on')][0]?.click(); return 1"); sleep(2)
        let kept = ask("return \(eq)") as? String ?? "?"
        expect(before == tuned && keep == 1 && high != slot[3] && kept != before,"the equalizer went from \(slot[3]) to \(high) and was kept only when saved: \(before) / \(tuned) / \(kept)")
        ask("document.querySelector('main').scrollTo(0,9999); return 1"); sleep(1); shot("quality")
        // 7. In step with a PC: the code opens the app, a yes joins both libraries, photos included.
        let code = String(repeating:"ab",count:16), tell = "webkit.messageHandlers.aftertone.postMessage(JSON.stringify({cmd:'library',args:{}})).then((l)=>l.library)"
        // As the Camera does it: the phone opens the link, and may ask first. Through the app itself it would be started anew.
        XCUIDevice.shared.system.open(URL(string:"aftertone://pair?at=127.0.0.1&host=TEST-PC&key=\(code)")!)
        let yes = screen.buttons["Open"]
        if yes.waitForExistence(timeout:6) { say("        the phone asks before it opens the link"); yes.tap() }
        let asked = until("[...document.querySelectorAll('.pill')].some((b)=>b.innerText === 'Connect' && b.getBoundingClientRect().bottom < innerHeight - 60 && b.getBoundingClientRect().top > 60)",15); sleep(1); shot("invited")
        ask("await go('Connect'); return 1")
        let met = until("(await \(tell)).sync?.when",25); sleep(1); shot("synced")
        let have = ask("const l = await \(tell), p = l.playlists.find((p)=>p.id === 'frompc'), i = new Image(); i.src = p?.cover ?? ''; const data = await webkit.messageHandlers.aftertone.postMessage(JSON.stringify({cmd:'photo',args:{url:p?.cover ?? ''}})); return [l.liked.some((t)=>t.id === 'dz:901'),p?.tracks.length === 1,data.length === 400004].every(Boolean) + ' ' + data.length + ' ' + p?.cover") as? String ?? "nothing"
        expect(asked != nil && met != nil && have.hasPrefix("true"),"the PC's code was there after \(asked ?? -1) s, both met after \(met ?? -1) s: \(have)")
        let second = ask("const r = await webkit.messageHandlers.aftertone.postMessage(JSON.stringify({cmd:'pc',args:{at:['10.255.255.1','127.0.0.1'],key:'\(code)',path:'/api/library',body:'{}'}})); return [r.status,r.at,JSON.parse(r.body).library.history.length > 0].join(' ')",20) as? String ?? "nothing"
        expect(second == "200 1 true","it is found at its second address, and has what was played here: \(second)")
        let wrong = ask("const r = await webkit.messageHandlers.aftertone.postMessage(JSON.stringify({cmd:'pc',args:{at:['127.0.0.1'],key:'\(String(repeating:"cd",count:16))',path:'/api/library',body:'{}'}})); return r.status",20) as? NSNumber
        expect(wrong?.intValue == 401,"a wrong key is turned away: \(wrong ?? -1)")
        ask("await go('Disconnect'); return 1"); sleep(1)
        // 8. The same once more, with the player open and a song playing.
        say("        it is \(Date())")
        playlists(["tulus"])
        let new = ask("TRY",60) as? String ?? "no answer"
        expect(!new.contains("then nothing") && new != "no answer","new web pages still open: " + new)
        playlists(["rainy day"])
        official([("risalah hati","Risalah Hati","Bintang Lima"),("tulus monokrom","Monokrom","Monokrom")])
        say("        songs settled: \(ask("return localStorage.getItem('releases')") ?? "")")
        ask("await go('Close player'); return 1"); sleep(1)
        everything("untungnya bernadya","bernadya"); expect(top.lowercased().hasPrefix("bernadya"),"the artist on top is the one who sings it: \(top)")
        ask("await go('Search'); return 1"); sleep(1)
        ask("type('tulus'); return 1")
        _ = until("document.querySelector('.pageView:not([hidden]):not(.left) .star')",20)
        ask("await go('Dig deeper'); return 1"); sleep(1); shot("deeper")
        say("        the choices: \(ask("return [...document.querySelectorAll('.pageView:not([hidden]):not(.left) .tabs .pill')].map((b)=>b.innerText.trim()).join(', ')") ?? "")")
        ask("[...document.querySelectorAll('.pill')].find((b)=>b.innerText.trim()==='Playlists').click(); return 1")
        let there = until("document.querySelectorAll('.pageView:not([hidden]):not(.left) .wrap article').length > 9",25); sleep(3)
        expect(there != nil,"the list is on the page after \(there ?? -1) s"); shot("playlists")

        say("errors on the page: \(ask("return JSON.stringify(err)") ?? "")")
        say("DONE")
    }
}
