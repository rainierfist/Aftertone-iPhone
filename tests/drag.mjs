// What a finger does: beside the 3D player it scrolls Home, on the song's slider the colour stays under it, and the
// lyrics only move up and down. Playlists come from Spotify, in its order. `webkit` as the third argument is Safari's engine.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const engine = process.argv[3] || 'chromium'
const port = 43161 + (engine==='webkit') + (process.env.DIST ? 2 : 0)
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true},build:{outDir:process.env.DIST || 'dist'}})
const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true}))
const song = {id:'dz:1',title:'SIRENS',artist:'Travis Scott',album:'UTOPIA',albumId:8,artistId:7,duration:200,art:'/icon.png'}
const words = [[0,20,'One '],[20,40,'(Look-look-look-look-look-look-look…) '],[40,60,'ba'],[60,80,'by']]
const list = (id,title,saves,official)=>({kind:'link',id:0,title,subtitle:'By '+(official?'Spotify':'someone'),art:'/icon.png',url:'https://open.spotify.com/playlist/'+id,saves,...(official?{official}:{})})
const found = [list('a','This Is',224242,true),list('b','Mix',0,true),list('c','Fan list',45787),list('d','Small one',12)]
const answer = {
  home:{world:[],picked:[],indonesia:Array.from({length:10},(_,i)=>({...song,id:'dz:'+(20+i),title:'Hit '+i})),releases:[],like:[],artists:[],albums:[],playlists:[]},
  library:{rev:1,library:{history:[song],playlists:[]}}, save:{rev:2}, lookup:null, words_ready:false, words_saved:null, portrait:'',
  lyrics:[{source:'Better Lyrics',synced:true,lines:Array.from({length:12},(_,i)=>({t:i*20,text:words.map((w)=>w[2]).join(''),words:words.map(([s,e,t])=>[i*20+s/4,i*20+e/4,t])}))}],
  search:{artists:[{kind:'artist',id:7,title:'Travis Scott',subtitle:'Artist',art:'/icon.png'}],tracks:[song],albums:[],playlists:[]},
  spotify_page:{url:'https://open.spotify.com/artist/0Y5tJX1MQlPlqiwlOH1tJY',name:'Travis Scott',art:'/icon.png',followers:1,listeners:2,story:'',tracks:[song],plays:{},albums:[],related:[],appears:[],lists:[]}, playlists:found, resolve:{key:'none',duration:200,source:'YouTube Music'},
  open_link:{kind:'Playlist',title:'A list',subtitle:'someone',detail:'',art:'/icon.png',count:1,tracks:[song]},
}
const failed = []
const check = (ok,what)=>{ if (process.env.DIST) { console.log(ok?'  fine  ':'  FAULT ',what); return } if (!ok) failed.push(what); console.log(ok?'  ok ':'  FAILED ',what) }
try {
  for (const layout of engine==='webkit' ? ['phone'] : ['phone','window']) {
    const phone = layout==='phone'
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1360,height:860},hasTouch:phone,isMobile:phone})
    page.setDefaultTimeout(12000)
    const errors = [], asked = []
    page.on('pageerror',e=>errors.push(e.stack))
    const reply = (cmd,args)=>{ asked.push([cmd,args]); const lists=([c,a])=>c==='playlists' && a?.yields; if (lists([cmd,args]) && asked.filter(lists).length===1) return found.slice(2,3); return cmd in answer ? answer[cmd] : [] }
    await page.exposeFunction('reply',reply)
    await page.addInitScript((phone)=>{
      const was = HTMLElement.prototype.setPointerCapture
      window.held = 0
      HTMLElement.prototype.setPointerCapture = function(id) { if (this.matches('.deck')) window.held++; return was.call(this,id) }
      if (!phone) return
      // A player that needs most of a second to get to another part of the song, as over mobile data.
      const song = window.song = {time:30}
      const tell = ()=>song.id && window.aftertoneState({id:song.id,index:0,generation:song.generation,serial:song.generation,playing:!song.stopped,time:song.time,rate:song.stopped?0:1,duration:200})
      setInterval(()=>{ if(!song.stopped)song.time+=.2; tell() },200)
      window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
        const {cmd,args}=JSON.parse(raw)
        if(cmd==='expiry')return Date.now()+3e8
        if(cmd==='start')return Object.assign(song,{id:args.queue[args.index].id,generation:args.generation}),tell()
        if(cmd==='seek'){ (window.seeks??=[]).push(args.time); setTimeout(()=>{song.time=args.time;tell()},900); return true }
        return reply(cmd==='aftertone'?args.cmd:cmd,args)
      }}}}
    },phone)
    if (!phone) await page.route('**/api/*',async r=>r.fulfill({json:reply(r.request().url().split('/').pop(),r.request().postDataJSON())}))
    await page.goto(`http://127.0.0.1:${port}/`)
    await page.locator('.deck canvas').first().waitFor()
    await page.waitForTimeout(2600)
    console.log(`${engine}, ${layout}`)

    const cdp = engine==='chromium' && phone && await page.context().newCDPSession(page)
    const touch = (type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x===undefined?[]:[{x,y}]})
    const swipe = async (x,y,dx,dy,each)=>{ await touch('touchStart',x,y); for(let i=1;i<=14;i++){ await touch('touchMove',x+dx*i/14,y+dy*i/14); await page.waitForTimeout(18); await each?.(x+dx*i/14) } await touch('touchEnd'); await page.waitForTimeout(500) }
    if (cdp) {
      const deck = await page.locator('.deck').first().boundingBox(), middle = deck.y+deck.height/2
      const go = async (x,y)=>{
        await page.locator('main').evaluate(m=>m.scrollTo(0,0)); await page.evaluate(()=>{ window.held=0 }); await page.waitForTimeout(150)
        await swipe(x,y,0,-170)
        return page.evaluate(()=>({moved:document.querySelector('main').scrollTop,held}))
      }
      for (const [name,x,y] of [['left edge',9,middle],['left side',36,middle],['right edge',381,middle],['right side',352,middle],['beside it, above',195,deck.y+8]]) {
        const {moved,held} = await go(x,y)
        check(moved>80 && !held,`a finger at the ${name} scrolls Home: ${Math.round(moved)} px, 3D ${held?'turned':'left alone'}`)
      }
      const {moved,held} = await go(195,middle)
      check(moved<2 && held===1,`on the player it turns that instead: page ${Math.round(moved)} px`)
      await page.locator('main').evaluate(m=>m.scrollTo(0,0))
    }

    // The slider.
    await page.locator('main').getByRole('button',{name:'Play',exact:true}).first().click()
    if (phone) {
      await page.waitForTimeout(500)
      if (await page.getByRole('button',{name:'Open player',exact:true}).count()) await page.getByRole('button',{name:'Open player',exact:true}).click()
      await page.getByRole('button',{name:'Close player',exact:true}).waitFor()
      await page.waitForTimeout(1200)
      const wave = page.locator('section.phone .wave'), box = await wave.boundingBox()
      const fill = ()=>wave.evaluate((w)=>{ const b=w.getBoundingClientRect(), cut=parseFloat(getComputedStyle(w.querySelector('.done')).clipPath.match(/inset\(0px ([\d.]+)%/)?.[1] ?? 0); return b.left+b.width*(1-cut/100) })
      let worst = 0
      const near = async (x)=>{ worst = Math.max(worst,Math.abs(await fill()-x)) }
      const mid = box.y+box.height/2, from = box.x+box.width*.25, to = box.x+box.width*.8
      if (cdp) await swipe(from,mid,to-from,0,near)
      else { await page.mouse.move(from,mid); await page.mouse.down(); for(let i=1;i<=14;i++){ const x=from+(to-from)*i/14; await page.mouse.move(x,mid); await page.waitForTimeout(18); await near(x) } await page.mouse.up() }
      check(worst<3,`the colour stays under the finger: ${worst.toFixed(1)} px away at most`)
      let back = 0
      for (let i=0;i<20;i++) { back = Math.max(back,to-await fill()); await page.waitForTimeout(80) }
      check(back<4,`and waits there for the song: ${back.toFixed(1)} px back at most`)
      const seeks = await page.evaluate(()=>window.seeks ?? [])
      check(seeks.length===1 && Math.abs(seeks[0]-160)<2,`the song is moved once, on release: ${seeks.length} times`)
      const time = await page.locator('section.phone .times span').first().innerText()
      check(/^2:4\d$/.test(time),`and goes on from there: ${time}`)
      await page.getByRole('button',{name:'Lyrics',exact:true}).click()
      await page.getByRole('radio',{name:'Normal',exact:true}).click() // the lyrics are in motion until the list is asked for
    } else {
      await page.waitForTimeout(600)
      await page.locator('footer').getByRole('button',{name:'Lyrics',exact:true}).click()
    }
    const sheet = page.locator('.lyrics .scroll:visible').first()
    await sheet.locator('button').first().waitFor(); await page.waitForTimeout(900)
    const wide = await sheet.evaluate((s)=>{ const b=s.getBoundingClientRect(); s.scrollLeft=60; const moved=s.scrollLeft; s.scrollLeft=0
      const past=Math.max(...[...s.querySelectorAll('i')].map(e=>e.getBoundingClientRect().right))-b.right
      const lines=(e)=>new Set([...e.getClientRects()].map(r=>Math.round(r.top))).size
      const broken=[...s.querySelectorAll('span')].filter(e=>e.textContent.length<20 && e.getBoundingClientRect().height>parseFloat(getComputedStyle(e).fontSize)*1.7).length
      return {extra:s.scrollWidth-s.clientWidth,moved,past,broken} })
    check(wide.extra<=0 && !wide.moved,`the lyrics cannot move sideways: ${wide.extra} px too wide`)
    check(wide.past<=0,`no letter is cut off: the widest word ends ${Math.round(-wide.past)} px before the edge`)
    check(!wide.broken,'only a word wider than the page is broken up')
    if (process.env.SHOTS) await page.screenshot({path:`${process.env.SHOTS}/${engine}-${layout}-lyrics.png`})
    if (cdp) {
      const b = await sheet.boundingBox()
      await touch('touchStart',b.x+b.width-40,b.y+b.height/2); let slid = 0
      for(let i=1;i<=12;i++){ await touch('touchMove',b.x+b.width-40-i*18,b.y+b.height/2+i); await page.waitForTimeout(16); slid=Math.max(slid,Math.abs(await sheet.evaluate(s=>s.scrollLeft))) } await touch('touchEnd')
      check(slid===0,`nor when a finger pulls: ${Math.round(slid)} px`)
      await page.getByRole('button',{name:'Close player',exact:true}).click(); await page.waitForTimeout(600)
    } else if (phone) { await page.getByRole('button',{name:'Close player',exact:true}).click(); await page.waitForTimeout(600) }

    // Playlists.
    if (phone) { await page.getByRole('button',{name:'Search',exact:true}).last().click(); await page.waitForTimeout(700) }
    await page.locator('#search').fill('travis scott')
    if (!phone) await page.locator('#search').press('Enter')
    const shown = page.locator('.pageView:not([hidden]):not(.left)')
    await shown.locator('.star').waitFor()
    const titles = (root)=>root.locator('article strong').allInnerTexts()
    await shown.getByText('This Is',{exact:true}).waitFor()
    check((await titles(shown.locator('section').first())).join()==='Travis Scott radio,This Is,Mix,Fan list,Small one','playlists around the artist: a radio, Spotify\'s, then everyone\'s')
    await shown.getByRole('button',{name:'Playlists',exact:true}).click()
    await shown.locator('.wrap article').nth(3).waitFor(); await page.waitForTimeout(700)
    check(asked.filter(([c,a])=>c==='playlists' && a?.yields).length===4,'with few playlists there, Spotify is asked again and the list grows')
    check((await titles(shown)).join()==='This Is,Mix,Fan list,Small one','the search keeps the order: official first, then by saves')
    check((await shown.locator('article small').allInnerTexts()).join()==='224.2K saves,45.8K saves,12 saves','and says how many saved each')
    check(!(await shown.locator('.note').allInnerTexts()).join().includes('Deezer'),'no note speaks of Deezer')
    if (process.env.SHOTS) await page.screenshot({path:`${process.env.SHOTS}/${engine}-${layout}-playlists.png`})
    // Two of them are two recent searches.
    for (const name of ['This Is','Fan list']) { await shown.getByText(name,{exact:true}).click(); await page.waitForTimeout(700); await page.getByRole('button',{name:'Back',exact:true}).first().click(); await page.waitForTimeout(900) }
    check(asked.some(([c,a])=>c==='open_link' && a.url.endsWith('/c')),'a playlist opens by its address')
    await page.locator('#search').fill(''); await page.waitForTimeout(900)
    const recent = await shown.locator('li strong').allInnerTexts()
    check(['This Is','Fan list'].every(t=>recent.includes(t)),`recent searches keep both: ${recent}`)
    assert.deepEqual(errors,[])
    await page.close()
  }
} finally { await browser.close(); await server.close() }
if (failed.length) { console.error(failed.length+' failed'); process.exit(1) }
console.log('Dragging and playlists passed')
process.exit(0)
