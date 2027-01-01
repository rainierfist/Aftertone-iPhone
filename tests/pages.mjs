// The song menu, the quick buttons, search with its recent list, the artist page, the arrows between pages already
// seen, and an iPhone page that iOS ended while its song plays on.
// Run with `webkit` as the third argument for Safari's engine; `phone` or `window` as the fourth picks one layout.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const engine = process.argv[3] || 'chromium', only = process.argv[4]
const port = 43141 + (engine==='webkit') + 2*(only==='window')
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true}})
const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true}))
const art = '/icon.png'
const songs = Array.from({length:9},(_,i)=>({id:'dz:'+(i+1),title:'Song '+(i+1),artist:'U2',album:'Album '+(i+1),albumId:20+i,artistId:163,duration:200,art}))
const card = (kind,id,title,more={})=>({kind,id,title,subtitle:kind,art,...more})
const U2 = 'https://open.spotify.com/artist/51Blml2LZPmy7TTiAg47vQ', idOf = i=>String(i).padStart(22,'a'), at = i=>'https://open.spotify.com/album/'+idOf(i)
const albums = [['Boy','album','1980-10-20'],['War','album','1983-02-28'],['One','single','1992-02-24'],['Late','single','2026-11-01'],['Wide Awake','ep','1985-05-01'],['Pop','album','1997-03-03'],['Zooropa','album','1993-07-05'],['October','album','1981-10-12']].map(([t,form,date],i)=>card('album',40+i,t,{url:at(i),form,date,subtitle:date.slice(0,4)}))
const answer = {
  home:{world:[],picked:[],indonesia:[],releases:[],like:[],artists:[],albums:[],playlists:[]},
  search:{tracks:songs,artists:[card('artist',163,'U2'),card('artist',9,'U2 Tribute')],albums:[card('album',20,'Album 1')]},
  search_source:songs.slice(0,3), videos:songs.slice(0,3), playlists:[card('playlist',70,'Rock list')],
  about:{audience:'15.1M monthly audience',story:'Four people from Dublin.',photo:art,plays:[['Song 2','616M plays']],videos:[{id:'yt:aaaaaaaaaaa',title:'Song 1 (Official Video)',artist:'U2',art},...Array.from({length:8},(_,i)=>({id:'yt:bbbbbbbbbb'+i,title:'Clip '+i,artist:'U2',art}))]},
  spotify_page:{url:U2,name:'U2',art,followers:46296484,listeners:67096287,tracks:[songs[3],songs[0],...songs.filter((_,i)=>i!==3&&i!==0)],plays:{'dz:4':3307795474,'dz:1':616000000},story:'Four people from Dublin, says Spotify.',
    latest:albums[3].url,albums:[albums[1],...albums.filter((_,i)=>i!==1)],related:[card('artist',300,'Coldplay'),...Array.from({length:30},(_,i)=>card('artist',200+i,'Alike '+i))],
    appears:[card('album',90,'A Very Special Christmas')],lists:[{id:'u2',title:'This Is U2'}]},
  spotify_lists:[{...card('link',0,'This Is U2'),url:'https://open.spotify.com/playlist/u2'}],
  official_releases:[{kind:'album',id:idOf(1),title:'War',year:'1983',form:'album'},{kind:'album',id:idOf(60),title:'Three',year:'1979',form:'ep'}], spotify_cards:[card('album',60,'Three',{url:at(60),form:'ep',date:'1979',subtitle:'1979'})],
  open_link:{title:'This Is U2',kind:'Spotify playlist',subtitle:'Spotify',tracks:songs,art},
  suggest:['u2 one','u2 with or without you'], mix:{title:'U2 radio',kind:'Radio',subtitle:'U2',tracks:songs,art},
  album:{title:'Album 1',kind:'Album',subtitle:'U2',tracks:songs,art}, playlist:{title:'Rock giants',kind:'Playlist',subtitle:'Deezer',tracks:songs,art},
  library:{rev:1,library:{searched:[{id:7,name:'Dewa 19'}],playlists:[{id:'m0aaaaaaaa',title:'Late drive',tracks:[]}]}}, save:{rev:2},
  lyrics:[], lookup:null, words_ready:false, words_saved:null, portrait:'', cover_by:art, resolve:{key:'none',duration:200,source:'YouTube Music'},
}
try {
  for (const layout of ['phone','window'].filter(l=>only ? l===only : l==='phone' || engine!=='webkit')) {
    const phone = layout==='phone', say = what=>console.log(engine,layout,what)
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone})
    page.setDefaultTimeout(8000)
    const errors = [], asked = []
    page.on('pageerror',e=>errors.push(e.stack))
    const mine = structuredClone(answer.library) // what this layout's app keeps
    const reply = (cmd,args)=>{ asked.push([cmd,args]); if (cmd==='save') Object.assign(mine.library,args.changes); return cmd==='library' ? mine : answer[cmd] ?? [] }
    await page.exposeFunction('reply',reply)
    if (phone) await page.addInitScript(()=>{
      const keep = sessionStorage // stands for the app around the page, which outlives it
      const tell = (song,time)=>setTimeout(()=>window.aftertoneState({id:song.queue[song.index].id,index:song.index,generation:song.generation,serial:song.generation,playing:true,time,duration:200,rate:1}),30)
      window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
        const {cmd,args}=JSON.parse(raw), now=JSON.parse(keep.song??'null')
        if(cmd==='expiry')return Date.now()+3e8
        if(cmd==='faces')return {hair:0.75,faces:[]}
        if(cmd==='start'){keep.song=JSON.stringify({queue:args.queue,index:args.index,generation:args.generation,repeat:args.repeat});tell(JSON.parse(keep.song),0);return true}
        if(cmd==='queue'){if(now){Object.assign(now,{queue:args.queue??now.queue,index:args.index??now.index});keep.song=JSON.stringify(now);tell(now,42)}return true}
        if(cmd==='place'){keep.place=args.place;return true}
        if(cmd==='resume')return {place:keep.place??'null',song:now}
        if(cmd==='watch'){keep.watched=args.videoId;return true}
        await new Promise(r=>setTimeout(r,60))
        return reply(cmd==='aftertone'?args.cmd:cmd,args)
      }}}}
    })
    else await page.route('**/api/*',async r=>{await new Promise(d=>setTimeout(d,60));return r.fulfill({json:reply(r.request().url().split('/').pop(),JSON.parse(r.request().postData()||'{}'))})})
    await page.goto(`http://127.0.0.1:${port}/`)
    const shown = page.locator('.pageView:not([hidden]):not(.left)')
    const button = (name,root=page)=>root.getByRole('button',{name,exact:true})
    const field = page.locator('#search'), menu = page.locator('.menu')
    const wait = ms=>page.waitForTimeout(ms)
    const count = async (list,n)=>{ for(let i=0;i<30 && await list.count()!==n;i++) await wait(100); assert.equal(await list.count(),n) }
    const order = ()=>shown.locator('h2').allInnerTexts().then(t=>t.map(x=>x.toLowerCase()))
    await field.waitFor(); await wait(700)

    // An empty field shows the recent searches, starting with artists looked for before.
    await field.click()
    await shown.getByText('Dewa 19').waitFor()
    await shown.locator('li img').waitFor() // nobody has a photo of them, so one of their covers stands in
    await field.pressSequentially('u2')
    await shown.getByText('with or without you').waitFor()
    await shown.locator('.star').waitFor()
    await button('Fill in u2 one',shown).click()
    assert.equal(await field.inputValue(),'u2 one','the arrow fills the suggestion in')
    assert(await field.evaluate(e=>e===document.activeElement),'and typing goes on')
    await field.fill('u2'); await wait(900)
    await field.blur()
    await count(shown.getByText('with or without you'),0) // suggestions leave with the keyboard

    // The artist comes first, then the songs, then playlists with that artist.
    const tops = await shown.evaluate(p=>['.star','ol li','section h2'].map(s=>p.querySelector(s).getBoundingClientRect().top))
    assert.deepEqual([...tops].sort((a,b)=>a-b),tops)
    assert.deepEqual(await order(),['featuring u2','albums','artists','more songs'])
    assert.equal(await shown.locator('ol').first().locator('li').count(),4)
    for (const [name,has] of [['Artists','U2 Tribute'],['Playlists','Rock list'],['Videos','Song 3'],['All','Song 1']]) {
      await button(name,shown).click()
      await shown.getByText(has,{exact:true}).first().waitFor()
    }
    await wait(500)
    say('search shows suggestions, the artist, songs, then playlists with the artist')

    // The menu opens at its dots, stays there, and the same dots close it.
    const dots = i=>button('More for Song '+i,shown).first()
    await dots(1).click(); await menu.waitFor(); await wait(450)
    const [d,m] = [await dots(1).boundingBox(),await menu.boundingBox()]
    assert(m.y>=d.y+d.height && m.y<d.y+d.height+20 && m.x+m.width<=page.viewportSize().width-8,`the menu hangs from its button: ${JSON.stringify([d,m])}`)
    assert(await menu.locator('.rim').evaluate(e=>getComputedStyle(e,'::before').animationName!=='none'),'its rim is alight')
    await dots(1).click(); await menu.waitFor({state:'detached',timeout:900})
    await dots(3).click(); await menu.waitFor(); await wait(400)
    await dots(1).click(); await wait(400); assert.equal(await menu.count(),1); assert.match(await menu.innerText(),/Song 1/) // another song's dots
    await page.mouse.click(phone?40:500,phone?400:480) // on a song, which must not start
    await menu.waitFor({state:'detached',timeout:900})
    assert(phone ? !(await page.evaluate(()=>sessionStorage.song)) : await page.locator('footer').getByText('Pick a song').count(),'a press beside the menu only closes it')
    await dots(2).click(); await menu.waitFor(); await wait(350)
    await page.locator('main').evaluate(e=>e.scrollBy(0,60)); await menu.waitFor({state:'detached',timeout:900})
    await page.locator('main').evaluate(e=>e.scrollTo(0,0)); await wait(200)
    say('the menu opens at its button and closes on a second press, a press beside it, and a scroll')

    // Quick buttons on every song.
    const row = shown.locator('ol li').nth(1)
    if (!phone) await row.hover()
    const quick = await row.locator('.quick button').evaluateAll(b=>b.map(e=>{const r=e.getBoundingClientRect();return [getComputedStyle(e).opacity,r.width,r.height]}))
    assert(quick.length===3 && quick.every(([o,w,h])=>+o===1 && w>=(phone?34:30) && h>=(phone?48:30)),JSON.stringify(quick))
    await button('Like Song 2',row).click()
    assert(await row.locator('.after').count(),'the light crosses the row')
    await button('Unlike Song 2',row).waitFor()
    await button('Add Song 2 to a playlist',row).click(); await menu.waitFor(); await wait(400)
    await menu.getByRole('menuitem',{name:'Late drive'}).click()
    await menu.waitFor({state:'detached'})
    await shown.getByText('Song 1',{exact:true}).first().click(); await wait(500)
    await button('Add Song 3 to the queue',shown).first().click({force:true}); await wait(300)
    const saved = asked.filter(([c])=>c==='save').map(([,a])=>JSON.stringify(a)).join()
    if (phone) assert(JSON.parse(await page.evaluate(()=>sessionStorage.song)).queue.some(t=>t.id==='dz:3'),'the song is lined up')
    await wait(900)
    const all = saved + asked.filter(([c])=>c==='save').map(([,a])=>JSON.stringify(a)).join()
    assert(/liked/.test(all) && /playlists/.test(all) && /recent/.test(all),'likes, playlists and recent searches are saved')
    say('like, playlist and queue are one press away')

    // The artist's page, the name and photo at once and everything else after.
    await shown.locator('.star .who').click()
    await shown.locator('h1',{hasText:/u2/i}).first().waitFor()
    await shown.locator('.about').waitFor(); await wait(700)
    assert.deepEqual(await order(),['popular','popular releases','featuring u2','music videos','about','fans also like','appears on'])
    // The picture runs to the window's edges, beneath the panel too; the scrollbar takes no strip of it.
    const edges = () => shown.locator('.back').evaluate(e=>{const r=e.getBoundingClientRect(),m=e.closest('main');return [r.top,r.right-innerWidth,m.clientWidth-innerWidth]})
    assert.deepEqual(await edges(),[0,0,0])
    if (!phone) {
      await page.locator('footer').getByRole('button',{name:/up next|queue/i}).last().click(); await wait(600)
      assert.deepEqual(await edges(),[0,0,0])
      const [right,panel] = await page.evaluate(()=>[document.querySelector('.pageView:not([hidden]):not(.left) ol li').getBoundingClientRect().right,document.querySelector('aside').getBoundingClientRect().left])
      assert(right<panel,'the songs keep clear of the panel')
      await page.locator('footer').getByRole('button',{name:/up next|queue/i}).last().click(); await wait(600)
      const rail = await page.locator('.rail').boundingBox()
      await page.mouse.move(rail.x+6,rail.y+4); await page.mouse.down(); await page.mouse.move(rail.x+6,rail.y+rail.height,{steps:4}); await page.mouse.up()
      const [at,end] = await page.locator('main').evaluate(m=>[m.scrollTop,m.scrollHeight-m.clientHeight]); assert(end>0 && end-at<2,'the scrollbar can be dragged')
      await page.locator('main').evaluate(e=>e.scrollTo(0,0)); await wait(250)
    }
    const popular = shown.locator('section',{has:page.getByRole('heading',{name:'Popular',exact:true})}).first()
    assert.equal(await popular.locator('li').count(),5)
    // Spotify's order and numbers where it has them, the album for the songs after those.
    assert.match(await popular.locator('li').nth(0).innerText(),/Song 4[^]*3\.3B plays/)
    assert.match(await popular.locator('li').nth(1).innerText(),/Song 1[^]*616M plays/)
    assert.match(await popular.locator('li').nth(2).innerText(),/Song 2[^]*Album 2/)
    const figures = await shown.locator('dl').innerText()
    assert(/67\.1M\s+Monthly listeners/i.test(figures) && /46\.3M\s+Followers/i.test(figures) && !/Deezer/.test(figures),figures)
    assert.match(await shown.locator('.about').innerText(),/says Spotify/)
    const lists = shown.locator('section',{has:page.getByRole('heading',{name:/featuring u2/i})}).first()
    assert.deepEqual((await lists.locator('strong').allInnerTexts()),['U2 radio','This Is U2'])
    assert(asked.some(([c,a])=>c==='spotify_page' && U2.endsWith(a.id)) && !asked.some(([c])=>c==='artist'),'all of it comes from the official page')
    await button('Show all',popular).click()
    await count(popular.locator('li'),9)
    const releases = shown.locator('section',{has:page.getByRole('heading',{name:'Popular releases'})}).first()
    assert.match(await releases.locator('li').first().innerText(),/Latest release\s+Late/)
    assert.match(await releases.locator('li').nth(1).innerText(),/War/,'then what Spotify calls popular')
    await button('Singles',releases).click()
    await count(releases.locator('li'),2)
    await button('All',releases).click(); await button('See discography',releases).click()
    await count(releases.locator('li'),9) // and one the page itself does not name
    assert(await shown.locator('section',{hasText:/fans also like/i}).last().locator('article').count()<30,'a long row is drawn as far as it is seen')
    if (phone) { await shown.locator('.film').first().click(); await wait(200); assert.equal(await page.evaluate(()=>sessionStorage.watched),'aaaaaaaaaaa') }
    say('the artist page has its songs, releases, playlists, videos, story and company')
    if (!phone) {
      const films = shown.locator('section',{hasText:'Music videos'}).locator('.row')
      await films.scrollIntoViewIfNeeded(); await wait(200)
      const f = await films.boundingBox()
      await page.mouse.move(f.x+900,f.y+60); await page.mouse.down(); await page.mouse.move(f.x+500,f.y+60,{steps:8}); await page.mouse.up(); await wait(200)
      assert(await films.evaluate(e=>e.scrollLeft)>=399,'the videos move with the mouse')
      assert(await page.locator('.app > section').evaluate(e=>getComputedStyle(e).visibility==='hidden'),'and none starts when they are let go')
      await films.evaluate(e=>e.scrollTo(0,0))
      say('the videos can be dragged')
    }

    // Going back and forward to pages already seen: whole from the first picture, asked for once.
    await page.evaluate(()=>window.scrollMain=document.querySelector('main').scrollTo(0,900)); await wait(200)
    const arrow = name=>button(name,page.locator('header')).first().click()
    const film = async name=>{
      await page.evaluate(()=>{window.frames_=[];const t0=performance.now();const look=()=>{const v=document.querySelector('.pageView:not([hidden]):not(.left)');window.frames_.push([Math.round(performance.now()-t0),+v.dataset.page,v.querySelectorAll('li,article').length,!!v.querySelector('.note')&&/Loading|Searching/.test(v.innerText)]);if(performance.now()-t0<900)requestAnimationFrame(look)};requestAnimationFrame(look)})
      const from = await shown.getAttribute('data-page')
      await arrow(name); await wait(950)
      const seen = (await page.evaluate(()=>window.frames_)).filter(f=>f[1]!==+from)
      assert(seen.length>5 && seen.every(f=>!f[3] && f[2]>=Math.min(5,seen.at(-1)[2])),`${name}: ${JSON.stringify(seen.slice(0,4))}`)
      return seen
    }
    const once = asked.filter(([c])=>['spotify_page','search','about'].includes(c)).length
    await film('Back'); assert.equal(await field.inputValue(),'u2')
    await film('Forward')
    assert.equal(asked.filter(([c])=>['spotify_page','search','about'].includes(c)).length,once,'nothing is asked twice')
    assert(Math.abs(await page.locator('main').evaluate(e=>e.scrollTop)-900)<4,'and it stands where it was left')
    say('the arrows bring back whole pages at once')

    // iOS ends the page; the song plays on, and the new page takes both up again.
    if (phone) {
      await wait(400)
      await page.reload()
      await button('Open player').waitFor()
      await wait(700)
      assert.match(await page.locator('footer, .dock, section.phone').first().innerText().catch(()=>'')+await button('Open player').evaluate(e=>e.parentElement.innerText+e.innerText),/Song 1/,'the mini player shows the song')
      await shown.locator('h1',{hasText:/u2/i}).first().waitFor()
      await arrow('Back'); await shown.locator('.star').waitFor(); assert.equal(await field.inputValue(),'u2')
      assert.equal(JSON.parse(await page.evaluate(()=>sessionStorage.song)).index,0,'the song was not started again')
      say('a page that was ended comes back with its song, its place and its arrows')
    } else { await arrow('Back'); await wait(700) }

    // What was opened is in the recent list, can be taken out, and the list cleared.
    await button('Clear search').click(); await field.blur()
    const recent = shown.locator('ul li')
    await shown.getByRole('heading',{name:'Recent searches'}).waitFor(); await wait(400)
    assert.deepEqual((await recent.locator('strong').allInnerTexts()).slice(0,3),['U2','Song 1','Dewa 19'])
    await button('Remove Song 1 from recent searches',shown).click(); await wait(500)
    assert.deepEqual(await recent.locator('strong').allInnerTexts(),['U2','Dewa 19'])
    await button('Clear recent searches',shown).click(); await wait(700)
    assert.equal(await recent.count(),0)
    say('recent searches are kept, removed and cleared')
    assert.deepEqual(errors,[])
    await page.close()
  }
} finally { await browser.close(); await server.close() }
