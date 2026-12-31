// No heading loses the edge of a letter: each is drawn once as it is and once with nothing cutting it off, and both
// must look the same, for wide last letters ("Sheila on 7") and for accents ("Beyoncé"). `webkit` as the third
// argument is Safari's engine.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const engine = process.argv[3] || 'chromium'
const port = 43201 + (engine==='webkit')
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true}})
const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true}))
const song = (id,title)=>({id,title,artist:'Sheila On 7',album:'07 Des',albumId:5,artistId:7,duration:200,art:'/icon.png'})
const tracks = [song('dz:1','Seberapa Pantas'),song('dz:2','Tunjuk Satu Bintang')]
const card = (kind,id,title,more={})=>({kind,id,title,subtitle:'Sheila On 7',art:'/icon.png',...more})
const artist = card('artist',7,'Sheila On 7',{subtitle:'Artist'}), album = card('album',5,'07 Des'), own = {id:'a',title:'Drive 7',tracks,created:1,updated:1}
const answer = {
  home:{world:tracks,picked:tracks,indonesia:tracks,releases:[album],like:[artist],artists:[artist],albums:[album],playlists:[card('playlist',4,'Hits 2027')]},
  library:{rev:1,library:{history:tracks,liked:tracks,playlists:[own],recent:[artist,album]}}, save:{rev:2}, lookup:null, words_ready:false, words_saved:null, portrait:'', release:null, full_covers:[],
  lyrics:[{source:'x',synced:true,lines:[{t:0,text:'Seberapa pantas 7'},{t:90,text:'Kau untukku'}]}], search:{artists:[artist],tracks,albums:[album],playlists:[]}, settle:{tracks,people:{}},
  spotify_page:{url:'https://open.spotify.com/artist/6q87vizIEdEN4NvlR6mjfT',name:'Sheila On 7',art:'/icon.png',followers:350,listeners:2700000,story:'',tracks,plays:{},albums:[album],related:[artist],appears:[],lists:[]}, about:{audience:'2.7M',plays:[],videos:[],bio:'A band.'},
  album:{kind:'Album',title:'07 Des',subtitle:'Sheila On 7',detail:'2002',art:'/icon.png',artistId:7,tracks},
}
const failed = []
const check = (ok,what)=>{ if (!ok) failed.push(what); console.log(ok?'  ok ':'  FAILED ',what) }
try {
  await Promise.all(['phone','window'].map(async (layout)=>{
    const phone = layout==='phone', seen = new Set()
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1360,height:860},hasTouch:phone,isMobile:phone,deviceScaleFactor:2})
    page.setDefaultTimeout(9000)
    await page.exposeFunction('reply',(cmd)=>cmd in answer ? answer[cmd] : [])
    if (phone) await page.addInitScript(()=>{ window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
      const {cmd,args}=JSON.parse(raw)
      if(cmd==='expiry')return Date.now()+3e8
      if(cmd==='start'){ const id=args.queue[args.index].id; setTimeout(()=>window.aftertoneState({id,index:args.index,generation:args.generation,serial:args.generation,playing:true,time:1,rate:1,duration:200,videoId:'abc',sound:{codec:'FLAC',kbps:900,lossless:true}}),50); return true }
      return window.reply(cmd==='aftertone'?args.cmd:cmd,args)
    }}}} })
    else await page.addInitScript(()=>{
      window.isTauri=true
      window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback:()=>1,invoke:async(cmd,{cmd:c,args}={})=>cmd==='api'?window.reply(c,args):null}
    })
    const headings = async (where)=>{
      await page.waitForTimeout(1300)
      const found = await page.evaluate(()=>[...document.querySelectorAll('body *')].flatMap((e)=>{
        const cs = getComputedStyle(e), text = [...e.childNodes].find((n)=>n.nodeType===3 && n.data.trim()), r = e.getBoundingClientRect()
        if (!(text || e.matches('input.name')) || !(parseFloat(cs.letterSpacing)<0 || cs.backgroundClip==='text') || !r.width || !e.checkVisibility({visibilityProperty:true,opacityProperty:true}) || e.closest('[aria-hidden=true]:not(.line), .left, [hidden], .now .big')) return []
        const key = [e.closest('[class]:not(.clip)')?.className,e.parentElement.className,e.tagName,cs.fontSize,cs.backgroundClip].join(' ').replace(/svelte-\w+/g,'').replace(/\s+/g,' ')
        e.dataset.probe = key; return [key]
      }))
      for (const key of new Set(found)) {
        if (seen.has(key)) continue; seen.add(key)
        const box = await page.evaluate(async (key)=>{
          const e = [...document.querySelectorAll('[data-probe]')].find((x)=>x.dataset.probe===key); if (!e) return null
          const style = document.createElement('style'); style.id = 'probing'
          style.textContent = 'html,body{background:#000!important} *{visibility:hidden!important;transition:none!important;animation:none!important} .probe{visibility:visible!important;color:#fff!important;background-color:transparent!important} .probe.paint{background-image:linear-gradient(#fff,#fff)!important;color:transparent!important} .free{overflow:visible!important;mask:none!important;clip-path:none!important} .free.paint{background-image:none!important;color:#fff!important}'
          document.head.append(style); e.classList.add('probe'); if (getComputedStyle(e).backgroundClip==='text') e.classList.add('paint')
          const node = [...e.childNodes].find((n)=>n.nodeType===3 && n.data.trim())
          window.back = node ? [node,node.data] : [e,e.value]
          if (node) node.data = 'ÉÅQJ7'; else e.value = 'ÉÅQJ7'
          // The page may still move while what comes into sight is laid out.
          for (let still = 0, was = null, i = 0; still<8 && i<90; i++) { e.scrollIntoView({block:'center',inline:'center'}); await new Promise((r)=>requestAnimationFrame(r)); const y = e.getBoundingClientRect().top; still = y===was ? still+1 : 0; was = y }
          const r = e.getBoundingClientRect(), left = Math.max(0,r.left-14), top = Math.max(0,r.top-14)
          return {x:left,y:top,width:Math.min(innerWidth,r.right+14,left+420)-left,height:Math.min(innerHeight,r.bottom+14)-top}
        },key)
        if (!box || box.width<=0 || box.height<=0) continue
        const shot = async ()=>(await page.screenshot({clip:box,animations:'allow'})).toString('base64')
        const as = await shot()
        await page.evaluate(()=>{ const e = document.querySelector('.probe'); e.classList.add('free'); e.closest('.line')?.classList.add('free') })
        const whole = await shot()
        const cut = await page.evaluate(async ([a,b])=>{
          const read = async (s)=>{ const i = new Image(); i.src = 'data:image/png;base64,'+s; await i.decode(); const c = Object.assign(document.createElement('canvas'),{width:i.width,height:i.height}), x = c.getContext('2d'); x.drawImage(i,0,0); return x.getImageData(0,0,i.width,i.height) }
          const p = await read(a), q = await read(b); let n = 0, ink = 0, l = 1e9, r = -1, t = 1e9, m = -1
          for (let i = 0; i<q.data.length; i += 4) { if (q.data[i]>90) ink++; if (q.data[i]-p.data[i]>90) { n++; const x = i/4%q.width, y = Math.floor(i/4/q.width); l = Math.min(l,x); r = Math.max(r,x); t = Math.min(t,y); m = Math.max(m,y) } }
          document.getElementById('probing').remove(); for (const e of document.querySelectorAll('.free')) e.classList.remove('free'); document.querySelector('.probe').classList.remove('probe','paint')
          const [node,old] = window.back; if (node.nodeType===3) node.data = old; else node.value = old
          return {n,ink,where:n?`${r-l+1} x ${m-t+1} at ${l},${t} of ${q.width} x ${q.height}`:''}
        },[as,whole])
        check(cut.ink>40 && cut.n<6,`${layout}, ${where}: ${key}${cut.n<6?'':`, cut ${cut.n} dots, ${cut.where}`}${cut.ink>40?'':', nothing to see'}`)
      }
    }
    const shown = page.locator('.pageView:not([hidden]):not(.left)')
    await page.goto(`http://127.0.0.1:${port}/`)
    await page.locator('.deck canvas').first().waitFor()
    await headings('Home')
    await page.locator('#search').click(); await headings('recent searches')
    await page.locator('#search').fill('sheila on 7'); await shown.locator('.star').waitFor(); await headings('a search')
    await shown.locator('.star .who').click(); await shown.locator('dl').waitFor(); await headings('an artist')
    await shown.getByRole('button',{name:'07 Des'}).first().click().catch(()=>{}); await headings('an album')
    const tab = (name)=>page.getByRole('button',{name,exact:true}).first().click()
    await tab('Library'); await headings('Library')
    await shown.getByRole('button',{name:/Drive 7/}).first().click(); await headings('an own playlist')
    if (phone) {
      await shown.locator('ol button.main').first().click(); await page.waitForTimeout(700); await headings('the small player')
      await page.getByRole('button',{name:'Open player'}).first().click(); await headings('the player')
      await page.getByRole('button',{name:'Lyrics',exact:true}).last().click(); await headings('the lyrics')
      await page.getByRole('button',{name:'Close player'}).click(); await page.waitForTimeout(700)
    }
    await (phone ? tab('Library').then(()=>shown.getByRole('button',{name:/sound|equalizer/i}).first().click()) : page.getByRole('button',{name:'Equalizer and quality'}).click()).catch(()=>{}); await headings('Sound')
    await page.close()
  }))
} finally { await browser.close(); await server.close?.(); server.httpServer?.close() }
assert.deepEqual(failed,[])
console.log(`${engine}: headings are whole passed`)
process.exit(0)
