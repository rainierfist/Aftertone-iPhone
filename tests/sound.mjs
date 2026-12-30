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

    // --- Lossless is said when it is, after the artist's name.
    await press(page.locator('main li').filter({hasText:'Separuh Aku'}).first())
    const bar = page.locator('footer').last()
    await bar.locator('.badge').waitFor()
    await page.waitForTimeout(900)
    assert.match(await bar.innerText(),/Dewa 19\s*Lossless/)
    assert.equal(await bar.locator('.badge').getAttribute('title'),'FLAC, 24-bit / 96 kHz')
    const middle = async (n) => { const b = await n.boundingBox(); return [b.x+b.width/2,b.y+b.height/2] }
    if (phone) {
      // In the open player the top line stays by itself, level with the arrows and in the middle.
      await page.getByRole('button',{name:'Open player'}).click()
      await page.waitForTimeout(900)
      const [x,y] = await middle(page.locator('header > .clip')), [,level] = await middle(page.getByRole('button',{name:'Close player'}))
      assert(Math.abs(y-level)<=2 && Math.abs(x-195)<=2,`the top line is level: ${x} ${y}, ${level}`)
    }
    // Every part of the slider can be pressed.
    const wave = await page.locator('.wave:visible').last().boundingBox()
    assert.equal(await page.evaluate(({x,y,width,height})=>[.1,.3,.5,.7,.9].every((a)=>[2,height/2,height-2].every((b)=>document.elementFromPoint(x+width*a,y+b)?.matches('.wave input'))),wave),true,'nothing lies over the slider')
    if (phone) {
      await page.getByRole('button',{name:'Close player'}).click()
      await page.waitForTimeout(700)
      await page.getByRole('button',{name:'Library',exact:true}).last().click()
      await page.locator('main .row',{hasText:'Sound'}).click()
    } else await bar.locator('.badge').click()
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

    // --- The equalizer: four parts of the music, each by its name.
    await page.locator('main').evaluate((m)=>m.scrollTo(0,0))
    await page.waitForTimeout(400)
    const parts = ['Bass','Mids','Voice','Treble'], tone = (name) => page.getByRole('slider',{name,exact:true}), sun = page.locator('main .sun')
    const value = async (n) => Number(await n.getAttribute('aria-valuenow'))
    const values = () => Promise.all(parts.map((n)=>value(tone(n))))
    const shape = () => page.getByRole('radiogroup',{name:'Shape of the sound'}).locator('[aria-checked=true]').innerText()
    const pick = async (name) => { await page.getByRole('radio',{name,exact:true}).click(); await page.waitForTimeout(500) }
    assert.deepEqual(await page.getByRole('radiogroup',{name:'Shape of the sound'}).getByRole('radio').allInnerTexts(),['Off','Signature','Deep','Vocal'])
    assert.equal(await shape(),'Off')
    assert.deepEqual(await values(),[0,0,0,0])
    const cdp = engine==='chromium' && phone ? await page.context().newCDPSession(page) : null
    async function drag(n,by) {
      const [x,y] = await middle(n)
      if (cdp) {
        const touch = (type,to)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:to===null?[]:[{x,y:to}]})
        await touch('touchStart',y); for (let i=1;i<=6;i++) await touch('touchMove',y+by*i/6)
        await page.waitForTimeout(250); await touch('touchEnd',null)
      } else { await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x,y+by,{steps:6}); await page.waitForTimeout(250); await page.mouse.up() }
      await page.waitForTimeout(900)
    }
    const sea = await page.locator('main .sea').boundingBox(), dB = sea.height*.245/12
    const rest = (await middle(tone('Voice')))[1]
    await drag(tone('Voice'),-6*dB)
    assert.deepEqual(await values(),[0,0,6,0],'lifting a drop turns up its part alone')
    assert.equal(await shape(),'Yours','and turns the equalizer on')
    assert.equal(await page.locator('main').evaluate((m)=>m.scrollTop),0,'and does not scroll the page')
    assert(Math.abs((await middle(tone('Voice')))[1]-(rest-6*dB))<3,'the drop floats where it was let go')
    await tone('Voice').focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(700)
    assert.deepEqual(await values(),[0,0,5,0])
    const made = [...lib.eq.own]
    // Half as much quieter as the bells are louder at most, checked with the browser's own filters.
    const most = (bands) => page.evaluate((bands)=>{
      const c = new OfflineAudioContext(1,1,48000), hz = Float32Array.from({length:600},(_,i)=>20*1000**(i/600)), all = new Float32Array(600), mag = new Float32Array(600)
      bands.forEach((gain,i)=>{ new BiquadFilterNode(c,{type:'peaking',Q:1.1,gain,frequency:[32,64,125,250,500,1000,2000,4000,8000,16000][i]}).getFrequencyResponse(hz,mag,new Float32Array(600)); mag.forEach((m,k)=>all[k]+=20*Math.log10(m)) })
      return Math.max(0,...all)
    },bands)
    if (phone) assert.equal(last('sound').watch,true)
    await pick('Signature')
    const signature = [5.5,5.5,1.5,-2.5,1,1.5,2,2.5,4.5,7]
    assert.deepEqual(lib.eq.bands,signature)
    assert.deepEqual(await values(),[6,1,2,6])
    if (phone) assert.deepEqual(last('sound').gains,signature)
    if (phone && engine==='chromium') { const {gains,quiet} = last('sound'), loudest = await most(gains); console.log(engine,'loudest',loudest.toFixed(2),'made quieter by',quiet); assert(-quiet>=loudest/2-.1 && -quiet<loudest/2+.3) }
    // A name held down lets its part be heard alone, for as long as it is held; one right after the other too.
    const grab = async (name) => { await page.mouse.move(...await middle(page.getByRole('button',{name:new RegExp('^Hold to hear only: '+name)}))); await page.mouse.down(); await page.waitForTimeout(400) }
    await grab('Bass')
    assert.equal(await page.locator('main .sea.alone').count(),1)
    await page.mouse.up()
    await grab('Voice')
    if (phone) { const {gains} = last('sound'); assert(gains[0]===-20 && gains[6]>0 && gains[9]===-20,'only the voice is heard: '+gains) }
    assert.equal(await page.locator('main .sea.alone').count(),1)
    await page.mouse.up(); await page.waitForTimeout(400)
    assert.equal(await page.locator('main .sea.alone').count(),0)
    if (phone) assert.deepEqual(last('sound').gains,signature,'let go, the music is back')
    assert.deepEqual(lib.eq.bands,signature,'and nothing has changed')
    await pick('Yours')
    assert.deepEqual(lib.eq.bands,made,'the shape made by hand is kept')
    if (engine==='chromium') {
      const [x,y] = await middle(tone('Voice'))
      for (let i=0;i<2;i++) { phone ? await page.touchscreen.tap(x,y) : await page.mouse.click(x,y); await page.waitForTimeout(60) }
      await page.waitForTimeout(200)
      assert.equal(await value(tone('Voice')),0,'two quick presses let a tone go')
    }
    // Turned off and on again by the sun, the sea is still drawn.
    await pick('Signature')
    await sun.click({position:{x:40,y:40}}); await page.waitForTimeout(700)
    assert.equal(await shape(),'Off')
    if (phone) assert.deepEqual(last('sound').gains,Array(10).fill(0))
    assert.equal(await page.locator('main .sea canvas').evaluate((c)=>c.getContext('webgl2')?.isContextLost()),false,'the sea stays drawn')
    await sun.click({position:{x:40,y:40}}); await page.waitForTimeout(700)
    assert.equal(await shape(),'Signature')
    assert.equal(lib.eq.on,true,'and that is kept')
    if (phone) {
      await page.getByRole('button',{name:'Home',exact:true}).last().click()
      await page.waitForTimeout(900)
      assert.equal(last('sound').watch,false,'the phone stops listening once the sea is out of sight')
      await page.getByRole('button',{name:'Open player'}).click()
      await page.waitForTimeout(900)
      await page.getByRole('button',{name:'Equalizer',exact:true}).click()
      await page.waitForTimeout(700)
      assert.equal(last('sound').watch,true)
      const box = await page.locator('.lone .sea').boundingBox()
      assert(box.x>=0 && box.x+box.width<=390 && box.width>300 && box.height>300,'the sea fits the player')
      assert.deepEqual(await page.locator('.lone .choice button').evaluateAll((all)=>all.filter((b)=>b.scrollWidth>b.clientWidth).map((b)=>b.innerText)),[],'every word has room')
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log(engine,'sound passed')
} finally { await browser.close(); server.httpServer.close() }
