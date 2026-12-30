// The equalizer, the quality of songs and the mark for lossless ones; and Home stays still when a song on it is
// played. Run with `webkit` as the third argument for Safari's engine.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const engine = process.argv[3] || 'chromium'
const port = 43171 + (engine==='webkit')
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true},build:{outDir:process.env.DIST || 'dist'}})
const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true,args:['--autoplay-policy=no-user-gesture-required','--mute-audio']}))
const names = ['Kangen','Risalah Hati','The Show Must Go On Forever And A Day','Separuh Aku','Roman Picisan','Cinta Gila Di Kota Tua','Pupus']
const songs = names.map((title,i)=>({id:'dz:'+(i+1),title,artist:'Dewa 19',album:'Bintang Lima',albumId:8,artistId:7,duration:200,art:'/icon.png'}))
const lossless = {codec:'FLAC',lossless:true,bits:24,rate:96000,kbps:2500}
const lossy = {codec:'AAC',lossless:false,bits:0,rate:44100,kbps:128}
// Three minutes of a quiet 64 Hz tone, as a WAV.
const rate = 8000, wav = Buffer.alloc(44+rate*180*2)
wav.write('RIFF',0); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22); wav.writeUInt32LE(rate,24); wav.writeUInt32LE(rate*2,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(wav.length-44,40)
for (let i=0;i<rate*180;i++) wav.writeInt16LE(Math.sin(i*2*Math.PI*64/rate)*9000,44+i*2)

try {
  for (const layout of engine==='webkit' ? ['phone'] : ['phone','window']) {
    const phone = layout==='phone'
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone,isMobile:phone})
    page.setDefaultTimeout(9000)
    const errors = [], told = []
    page.on('pageerror',e=>errors.push(e.stack))
    let lib = {history:songs,playlists:[]}, rev = 1, own = []
    const answer = {home:{world:[],picked:[],indonesia:songs.map((t)=>({...t,id:t.id+'0',title:'Hit '+t.title})),releases:[],like:[],artists:[],albums:[],playlists:[]},lyrics:[],lookup:null,words_ready:false,words_saved:null,portrait:''}
    await page.exposeFunction('reply',(cmd,args)=>{
      told.push([cmd,args])
      if (cmd==='library') return {rev,library:lib}
      if (cmd==='save') { Object.assign(lib,args.changes); return {rev:++rev} }
      if (cmd==='local_tracks') return own
      if (cmd==='add_files') { own = [{...songs[0],id:'file:00000000-0000-0000-0000-000000000000.flac'}]; return {added:1,refused:'notes is not a kind of file this iPhone plays'} }
      if (cmd==='resolve') return {key:'k'+args.track.id.slice(3),duration:180,source:'YouTube Music',...(args.track.id==='dz:3' ? lossy : lossless)}
      return answer[cmd] ?? []
    })
    if (phone) await page.addInitScript(([lossless,lossy])=>{
      let state
      window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
        const {cmd,args}=JSON.parse(raw)
        if(cmd==='expiry')return Date.now()+3e8
        if(cmd==='start'){
          const id = args.queue[args.index].id
          state={id,index:args.index,generation:args.generation,serial:args.generation,playing:true,time:0,duration:200,videoId:'x'}
          window.aftertoneState(state)
          return void setTimeout(()=>window.aftertoneState({...state,time:1,sound:id==='dz:3'?lossy:lossless}),300)
        }
        return reply(cmd==='aftertone'?args.cmd:cmd,args)
      }}}}
    },[lossless,lossy])
    else {
      await page.addInitScript(()=>{
        window.isTauri=true
        window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback:()=>1,invoke:async(cmd,{cmd:c,args}={})=>cmd==='api'?reply(c,args):null}
      })
      await page.route('http://stream.localhost/**',(r)=>{
        const [from,to] = (r.request().headers().range || 'bytes=0-').slice(6).split('-')
        const end = to ? +to : wav.length-1
        return r.fulfill({status:206,headers:{'Access-Control-Allow-Origin':'*','Content-Type':'audio/wav','Accept-Ranges':'bytes','Content-Range':`bytes ${+from}-${end}/${wav.length}`},body:wav.subarray(+from,end+1)})
      })
    }
    const last = (cmd) => told.findLast(([c])=>c===cmd)?.[1]
    const press = async (node) => { const b = await node.boundingBox(); const at = [b.x+b.width*.2,b.y+b.height/2]; phone ? await page.touchscreen.tap(...at) : await page.mouse.click(...at) }
    await page.goto(`http://127.0.0.1:${port}/`)
    await page.locator('#search').waitFor()
    await page.waitForTimeout(700)

    // --- Home stays still, whatever the length of the title that comes up, until it is left.
    const row = page.locator('main li').filter({hasText:'The Show Must Go On'}).first()
    await row.evaluate((e)=>e.scrollIntoView({block:'center'}))
    await page.waitForTimeout(500)
    await page.evaluate(()=>{ window.tops=[]; const el=[...document.querySelectorAll('main h2')].at(-1); const at=()=>{ tops.push(Math.round(el.getBoundingClientRect().top)); requestAnimationFrame(at) }; at() })
    const list = () => row.evaluate((e)=>e.parentElement.innerText)
    const order = await list()
    await press(row)
    await page.waitForTimeout(1600)
    const tops = await page.evaluate(()=>[Math.min(...tops),Math.max(...tops)])
    console.log(engine,layout,'the page moved by',tops[1]-tops[0],'px')
    assert(tops[1]-tops[0]<=1,'nothing on Home moves when a song is pressed')
    assert.equal(await list(),order,'the pressed song stays under the finger')
    assert.equal(lib.history[0].title,names[2],'and it plays')
    assert.equal(await page.locator('.badge').count(),0,'a stream is not called lossless')

    // --- Lossless is said when it is.
    await press(page.locator('main li').filter({hasText:'Separuh Aku'}).first())
    if (phone) { await page.waitForTimeout(700); await page.getByRole('button',{name:'Open player'}).click() }
    await page.locator('.badge').waitFor()
    await page.waitForTimeout(700)
    assert.match(await page.locator('.badge').innerText(),/Lossless\s*FLAC, 24-bit \/ 96 kHz/)
    // It keeps clear of the slider, so that every part of the bars can be pressed.
    const [mark,wave] = [await page.locator('.badge').boundingBox(),await page.locator('.wave:visible').last().boundingBox()]
    assert(mark.x>=wave.x+wave.width+12 || mark.y+mark.height+12<=wave.y,'the mark keeps clear of the slider')
    assert.equal(await page.evaluate(({x,y,width,height})=>[.1,.3,.5,.7,.9].every((a)=>[2,height/2,height-2].every((b)=>document.elementFromPoint(x+width*a,y+b)?.matches('.wave input'))),wave),true,'nothing lies over the slider')
    await page.locator('.badge').click()
    await page.locator('main h1',{hasText:'Sound'}).waitFor()
    await page.waitForTimeout(900)
    assert.match(await page.locator('main').innerText(),/Separuh Aku plays in\s*Lossless/i)

    // --- Quality: lossless unless said otherwise, by network on a phone.
    const levels = (name) => page.getByRole('radiogroup',{name})
    const chosen = (name) => levels(name).locator('[aria-checked=true]').innerText()
    if (phone) {
      assert.deepEqual(await Promise.all(['On Wi-Fi','On mobile data','Downloads'].map(chosen)),['Lossless','Lossless','Lossless'])
      await levels('On mobile data').getByText('Data saver').click()
      await page.waitForTimeout(500)
      assert.deepEqual(last('sound').quality,{pc:'lossless',wifi:'lossless',cellular:'saver',download:'lossless'})
      await page.getByRole('button',{name:'Add music files'}).click()
      await page.getByText('File added').waitFor()
    } else {
      assert.equal(await chosen('On this PC'),'Lossless')
      assert(told.filter(([c])=>c==='resolve').every(([,a])=>a.level==='lossless'))
      await levels('On this PC').getByText('High').click()
      await page.waitForTimeout(500)
      assert.equal(last('resolve').level,'high','the next song is looked for in the new quality')
      await levels('On this PC').getByText('Lossless').click()
    }
    await page.waitForTimeout(600)
    assert.equal(lib.quality[phone?'cellular':'pc'],phone?'saver':'lossless','the choice is kept')

    // --- The equalizer.
    await page.locator('main').evaluate((m)=>m.scrollTo(0,0))
    await page.waitForTimeout(400)
    const band = page.getByRole('slider',{name:'1k hertz'}), disc = page.locator('main .disc')
    const value = async (n) => Number(await n.getAttribute('aria-valuenow'))
    assert.equal(await disc.innerText(),'Off')
    assert.equal(await page.locator('main .shapes button').nth(1).innerText(),'Signature')
    const at = async (n) => { const b = await n.boundingBox(); return [b.x+b.width/2,b.y+b.height/2] }
    const cdp = engine==='chromium' && phone ? await page.context().newCDPSession(page) : null
    async function drag(n,by) {
      const [x,y] = await at(n)
      if (cdp) {
        const touch = (type,to)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:to===null?[]:[{x:to,y}]})
        await touch('touchStart',x); for (let i=1;i<=6;i++) await touch('touchMove',x+by*i/6)
        await page.waitForTimeout(250); await touch('touchEnd',null)
      } else { await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x+by,y,{steps:6}); await page.waitForTimeout(250); await page.mouse.up() }
      await page.waitForTimeout(500)
    }
    const width = (await page.locator('main .ring').boundingBox()).width
    await drag(band,width/2*.1)
    assert(Math.abs(await value(band)-6)<=1,'the rim follows the finger: '+await value(band))
    assert.equal(await disc.innerText(),'On','pulling turns it on')
    assert.equal(await page.locator('main').evaluate((m)=>m.scrollTop),0,'and does not scroll the page')
    const [rim] = await at(band)
    assert(Math.abs(rim-(await page.locator('main .ring').boundingBox()).x-width/2*(1+Math.sin(.55*Math.PI)*(.63+(await value(band))*.2/12)))<3,'the grip lies on the rim')
    await band.focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200)
    const now = await value(band)
    // Half as much quieter as the bells are louder at most, checked with the browser's own filters.
    const most = (bands) => page.evaluate((bands)=>{
      const c = new OfflineAudioContext(1,1,48000), hz = Float32Array.from({length:600},(_,i)=>20*1000**(i/600)), all = new Float32Array(600), mag = new Float32Array(600)
      bands.forEach((gain,i)=>{ new BiquadFilterNode(c,{type:'peaking',Q:1.1,gain,frequency:[32,64,125,250,500,1000,2000,4000,8000,16000][i]}).getFrequencyResponse(hz,mag,new Float32Array(600)); mag.forEach((m,k)=>all[k]+=20*Math.log10(m)) })
      return Math.max(0,...all)
    },bands)
    if (phone) {
      assert.equal(last('sound').gains[5],now)
      assert.equal(last('sound').watch,true)
    }
    await page.getByRole('button',{name:'808s'}).click()
    await page.waitForTimeout(900)
    assert.equal(await value(page.getByRole('slider',{name:'32 hertz'})),7)
    if (phone && engine==='chromium') { const {gains,quiet} = last('sound'), loudest = await most(gains); console.log(engine,'loudest',loudest.toFixed(2),'made quieter by',quiet); assert(-quiet>=loudest/2-.1 && -quiet<loudest/2+.3) }
    await page.getByRole('button',{name:'Yours'}).click()
    await page.waitForTimeout(300)
    assert.equal(await value(band),now,'the shape made by hand is kept')
    if (engine==='chromium') {
      const [x,y] = await at(band)
      for (let i=0;i<2;i++) { phone ? await page.touchscreen.tap(x,y) : await page.mouse.click(x,y); await page.waitForTimeout(60) }
      await page.waitForTimeout(200)
      assert.equal(await value(band),0,'two quick presses let a band go')
    }
    // Turned off and on again, the ring is still drawn.
    await disc.click(); await page.waitForTimeout(700)
    assert.equal(await disc.innerText(),'Off')
    if (phone) assert.deepEqual(last('sound').gains,Array(10).fill(0))
    assert.equal(await page.locator('main .ring canvas').evaluate((c)=>c.getContext('webgl2')?.isContextLost()),false,'the ring stays drawn')
    await disc.click(); await page.waitForTimeout(700)
    assert.equal(lib.eq.on,true,'and that is kept')
    if (phone) {
      await page.getByRole('button',{name:'Home',exact:true}).last().click()
      await page.waitForTimeout(900)
      assert.equal(last('sound').watch,false,'the phone stops listening once the ring is out of sight')
      await page.getByRole('button',{name:'Open player'}).click()
      await page.waitForTimeout(900)
      await page.getByRole('button',{name:'Equalizer',exact:true}).click()
      await page.waitForTimeout(700)
      assert.equal(last('sound').watch,true)
      const box = await page.locator('.lone .ring').boundingBox()
      assert(box.x>=0 && box.x+box.width<=390 && box.width>280,'the ring fits the player')
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log(engine,'sound passed')
} finally { await browser.close(); server.httpServer.close() }
