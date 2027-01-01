// The words in motion: which scene a line gets, and that each is there, whole and in its room, beside the 3D player and
// on the phone. Then the list, and back. `webkit` as the third argument is Safari's engine.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
globalThis.document = {createElement:()=>({getContext:()=>({measureText:(t)=>({width:t.length*120})})}),fonts:{load:async()=>{}}}
const {plan,waits} = await import('../src/lib/titles.js')
let bad = 0
const check = (ok,what)=>{ console.log(ok?'  ok ':'  FAILED ',what); bad+=!ok }

// --- The plan, for songs of every kind and script
const song = [
  [8,'Perjalanan membawamu',0.5],[12,'Bertemu denganku',0.6],[15,'Ku bertemu kamu',0.7],[18,'Seperti yang kau cari selama ini',0.55],
  [23,"I know she truthful we ain't gotta talk about the past no more",0.16],[26,'Look at ya, look at ya, look at ya',0.3],[30,'Kira kita akan bersama',0.5],
  [34,'뛰어',0.8],[36,'생각하지 마',0.5],[39,'夜に駆ける',0.9],[43,'Satu - Satunya cintaku',0.5],[47,'حبيبي يا نور العين',0.5],[51,'Kira kita akan bersama',0.5],[56,'I might',0.5],[70,'Ah',1.5],
].map(([t,text,each])=>{ let s=t; const words=text.split(' ').map((w)=>{ const p=[s,s+each*0.95,w+' ']; s+=each; return p }); return {t,text,words} })
const lines = song.map((l)=>({text:l.text,words:l.words.map(([s,e,text])=>[{s,e,text}]),end:l.words.at(-1)[1]}))
const scenes = plan(lines)
check(scenes.every(Boolean),`every line has a scene: ${scenes.map((s)=>s.kind).join(', ')}`)
check(scenes.every((s)=>['walk','window','trace','pour','echo','stack'].includes(s.kind)),'and none is a disc or a tape')
check(scenes.every((s,i)=>i<2 || !(s.kind===scenes[i-1].kind && s.kind===scenes[i-2].kind)),'none comes three times running')
check(scenes.every((s,i)=>!i || s.from>=scenes[i-1].to-1e-6),'a line is gone before the next comes')
check(scenes.every((s)=>s.to>=s.words.at(-1).s),'and not before its last word')
check(JSON.stringify(waits(scenes).map((w)=>Math.round(w.s)))==='[8,70]',`a ring runs in the long pauses alone: until ${waits(scenes).map((w)=>w.s)}`)
check(plan([{text:'♪',words:[[{s:1,e:2,text:'♪'}]],end:2}])[0]===null,'a note alone is no line')

// --- On the page
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const engine = process.argv[3] || 'chromium', port = 43171 + (engine==='webkit')
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true}})
const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true}))
const track = {id:'dz:1',title:'Hati-Hati di Jalan',artist:'Tulus',album:'Manusia',albumId:8,artistId:7,duration:200,art:'/figures/0.webp'}
const answer = {home:{world:[],picked:[],indonesia:[track],releases:[],like:[],artists:[],albums:[],playlists:[]},lyrics:[{source:'x',synced:true,lines:song}],library:{rev:1,library:{history:[track]}},save:{rev:2},lookup:null,words_ready:false,words_saved:null,portrait:'',network:{costly:true},resolve:{key:'none',duration:200,source:'x'}}
try {
  for (const layout of engine==='webkit' ? ['phone'] : ['phone','window']) {
    const phone = layout==='phone'
    console.log(`${engine}, ${layout}`)
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1360,height:860},hasTouch:phone})
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror',(e)=>errors.push(e.stack))
    await page.exposeFunction('reply',(cmd)=>answer[cmd] ?? [])
    await page.addInitScript(()=>{ window.webkit={messageHandlers:{aftertone:{postMessage:async(raw)=>{
      const {cmd,args}=JSON.parse(raw)
      if(cmd==='expiry')return Date.now()+3e8
      if(cmd==='faces')return {hair:0.75,faces:[]}
      if(cmd==='start'){ window.at=(time)=>window.aftertoneState({id:args.queue[args.index].id,index:args.index,generation:args.generation,serial:args.generation,playing:true,time,duration:200}); return void window.at(0) }
      return window.reply(cmd==='aftertone'?args.cmd:cmd,args)
    }}}} })
    await page.goto(`http://127.0.0.1:${port}/`)
    await page.locator('main').getByText('Hati-Hati di Jalan').first().waitFor()
    await page.locator('main .play, main button.go, main button:has-text("Play")').first().click()
    await page.waitForFunction(()=>window.at)
    if (phone) { await page.getByRole('button',{name:/open player/i}).first().click(); await page.getByRole('button',{name:'Lyrics',exact:true}).click() }
    else await page.getByRole('button',{name:'Open full view'}).first().click()
    await page.locator('.words canvas').first().waitFor(); await page.waitForTimeout(1500)
    const seen = {}
    for (const s of scenes) {
      const end = s.words.at(-1).e
      // While its last word is sung, when all of it stands there.
      const look = await page.evaluate(async([t,phone])=>{
        window.at(t); await new Promise((r)=>setTimeout(r,140))
        const c=[...document.querySelectorAll('.words canvas')].find((x)=>x.offsetParent && x.width>50), k=c.width/c.clientWidth, d=c.getContext('2d').getImageData(0,0,c.width,c.height).data
        let [l,r,top,low,n]=[1e9,-1,1e9,-1,0]
        for(let y=0;y<c.height;y+=3)for(let x=0;x<c.width;x+=3)if(d[(y*c.width+x)*4+3]>215){n++;l=Math.min(l,x);r=Math.max(r,x);top=Math.min(top,y);low=Math.max(low,y)}
        const box=document.querySelector(phone?'.view':'.voice').getBoundingClientRect(), o=c.getBoundingClientRect()
        return {kind:document.querySelector('.line[data-scene]')?.dataset.scene,n,l:l/k+o.left-box.left,r:box.right-o.left-r/k,t:top/k+o.top-box.top,b:box.bottom-o.top-low/k,w:(r-l)/k}
      },[Math.min(end-0.06,s.to-0.02),phone])
      seen[s.kind] ??= []
      seen[s.kind].push({...look,text:lines[s.i].text,want:s.kind})
    }
    for (const [kind,all] of Object.entries(seen)) {
      check(all.every((x)=>x.kind===kind && x.n>120),`${kind}: there, ${all.length} times`)
      // On the phone the largest letters are holes in a cover as large as the picture.
      if (phone && kind==='window') continue
      const out=all.filter((x)=>Math.min(x.l,x.r)<-6 || Math.min(x.t,x.b)<-6)
      check(!out.length,`${kind}: whole and in its room${out.length ? ' – not: '+out.map((x)=>`${x.text} ${[x.l,x.r,x.t,x.b].map(Math.round)}`).join(' | ') : ''}`)
    }
    if (phone) {
      const sky=await page.locator('.sky').boundingBox(), view=await page.locator('.view').boundingBox()
      check(sky.x===0 && sky.y===0 && sky.width===390 && sky.y+sky.height>view.y+view.height,'the picture starts at the upper edge and ends behind the controls')
    }
    else {
      // Nothing of the words may ever be behind the 3D player.
      const words=await page.locator('.words canvas').boundingBox(), deck=await page.evaluate(()=>Math.max(...[...document.querySelectorAll('.object .deck')].map((d)=>d.getBoundingClientRect().right)))
      check(deck>200 && words.x>=deck-1,`the words begin at ${Math.round(words.x)}, the 3D player ends at ${Math.round(deck)}`)
    }
    await page.waitForTimeout(200)
    if (!phone) await page.locator('.voice').hover()
    await page.getByRole('radio',{name:'Normal',exact:true}).click()
    await page.locator('.lyrics.big .scroll button:visible').first().waitFor()
    check(await page.locator('.lyrics.big .scroll button:visible').count()===song.length,'the list holds every line')
    await page.waitForTimeout(500)
    await page.getByRole('radio',{name:'Motion',exact:true}).click()
    await page.locator('.words canvas').first().waitFor()
    await page.locator('.lyrics.big').first().waitFor({state:'detached'})
    check(true,'and the words move again')
    check(!errors.length,`no error on the page${errors.length ? ': '+errors[0].slice(0,300) : ''}`)
    if (process.env.SHOTS) await page.screenshot({path:`${process.env.SHOTS}/words-${engine}-${layout}.png`})
    await page.close()
  }
} finally { await browser.close(); await new Promise((r)=>server.httpServer.close(r)) }
assert(!bad,`${bad} failed`)
