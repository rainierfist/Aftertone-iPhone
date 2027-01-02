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
        const play = HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play = function () { window.playing = this; return play.call(this) }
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
      await page.locator('main .row',{hasText:'Settings'}).click()
    } else {
      // The mark opens the settings, and leaves them again for the page before.
      await bar.locator('.badge').click(); await page.locator('main h1',{hasText:'Settings'}).waitFor(); await page.waitForTimeout(600)
      await bar.locator('.badge').click(); await page.locator('main h1',{hasText:'Settings'}).waitFor({state:'hidden'}); await page.waitForTimeout(600)
      await bar.locator('.badge').click()
    }
    await page.locator('main h1',{hasText:'Settings'}).waitFor()
    await page.waitForTimeout(900)
    assert.match(await page.locator('main').innerText(),/Separuh Aku plays in\s*Lossless/i)

    // --- Quality: lossless unless said otherwise, by network on a phone.
    const levels = (name) => page.getByRole('radiogroup',{name,exact:true})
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

    // --- The equalizer: ten glasses in the four parts of the music, each by its name.
    await page.locator('main').evaluate((m)=>m.scrollTo(0,0))
    await page.waitForTimeout(400)
    const bands = ['Sub','Kick','Punch','Warm','Body','Vocal','Lyric','Clear','Crisp','Air'], glass = (name) => page.getByRole('slider',{name,exact:true})
    const values = () => Promise.all(bands.map(async (n)=>Number(await glass(n).getAttribute('aria-valuenow'))))
    const shape = () => page.getByRole('radiogroup',{name:'Shape of the sound'}).locator('[aria-checked=true]').innerText()
    const pick = async (name) => { await page.getByRole('radio',{name,exact:true}).click(); await page.waitForTimeout(700) }
    const flat = Array(10).fill(0), signature = [5.5,5.5,1.5,-2.5,1,1.5,2,2.5,4.5,7]
    assert.equal(await page.getByRole('slider',{name:new RegExp(`^(${bands.join('|')})$`)}).count(),10)
    assert.deepEqual(await page.getByRole('radiogroup',{name:'Shape of the sound'}).getByRole('radio').allInnerTexts(),['Off','Signature','Yours'])
    assert.equal(await shape(),'Off')
    assert.deepEqual(await values(),flat)
    const cdp = engine==='chromium' && phone ? await page.context().newCDPSession(page) : null
    async function drag(from,to) {
      const step = (i)=>[from[0]+(to[0]-from[0])*i/12,from[1]+(to[1]-from[1])*i/12]
      if (cdp) {
        const touch = (type,at)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:at?[{x:at[0],y:at[1]}]:[]})
        await touch('touchStart',from); for (let i=1;i<=12;i++) await touch('touchMove',step(i))
        await page.waitForTimeout(250); await touch('touchEnd',null)
      } else { await page.mouse.move(...from); await page.mouse.down(); for (let i=1;i<=12;i++) await page.mouse.move(...step(i)); await page.waitForTimeout(250); await page.mouse.up(); await page.mouse.move(5,5) }
      await page.waitForTimeout(900)
    }
    const box = await glass('Vocal').boundingBox(), dB = (box.height-box.width)/24
    const [vx,vy] = await middle(glass('Vocal'))
    await drag([vx,vy],[vx,vy-6*dB])
    assert.deepEqual(await values(),[0,0,0,0,0,6,0,0,0,0],'a glass moves by itself, as far as the finger')
    // What is slid is heard at once, but nothing is kept and no other choice changes until it is saved.
    const choices = () => page.getByRole('radiogroup',{name:'Shape of the sound'}).getByRole('radio').allInnerTexts()
    assert.equal(await shape(),'New','and is heard as a new one')
    assert.deepEqual(await choices(),['Off','Signature','Yours','New'])
    assert.equal(lib.eq?.on ?? false,false,'nothing is kept yet')
    if (phone) assert.deepEqual(last('sound').gains,[0,0,0,0,0,6,0,0,0,0])
    await pick('Off'); assert.deepEqual(await values(),flat)
    await pick('New'); assert.deepEqual(await values(),[0,0,0,0,0,6,0,0,0,0],'it can be compared with the others')
    assert.equal(await page.locator('main').evaluate((m)=>m.scrollTop),0,'and does not scroll the page')
    const fill = await glass('Vocal').locator('.fill').boundingBox()
    assert(Math.abs(fill.height-(box.width+18*dB))<2,'the bead hangs where it says')
    await glass('Vocal').focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(700)
    assert.deepEqual(await values(),[0,0,0,0,0,5,0,0,0,0])
    // While a glass is slid its strings stay drawn, light runs through that one only, and no higher than its bead.
    await page.mouse.move(vx,vy); await page.mouse.down()
    for (let i=1;i<=8;i++) { await page.mouse.move(vx,vy-i*6); await page.waitForTimeout(16) }
    const slid = await page.evaluate(()=>[...document.querySelectorAll('main .slot')].map((s)=>{ const c=s.querySelector('canvas'), d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let ink=0; for(let k=0;k<d.length/4;k++) { const x=k%c.width/c.width; if(x>.2 && x<.8 && d[k*4+3]>20) ink++ } return {ink,lit:s.querySelector('.light').getAnimations().length,inside:!!s.querySelector('.fill > .light')} }))
    await page.mouse.up()
    assert(slid.every((s)=>s.ink>50 && s.inside),'every glass shows its strings: '+JSON.stringify(slid))
    assert.deepEqual(slid.map((s)=>s.lit),[0,0,0,0,0,1,0,0,0,0],'only the glass that is slid is lit')
    await page.mouse.move(5,5); await page.waitForTimeout(900)
    // A sweep to the side takes every glass on its way along.
    const [sx,sy] = await middle(glass('Sub')), [ax] = await middle(glass('Air'))
    await drag([sx,sy],[ax,sy-9*dB])
    const swept = await values()
    assert(swept[9]===9 && swept[0]<=1 && swept.every((v,i)=>!i || v>=swept[i-1]) && swept[5]>=4 && swept[5]<=6,'a sweep draws a line: '+swept)
    assert.equal(lib.eq?.own ?? null,null)
    await page.getByRole('button',{name:'Save as Yours'}).click(); await page.waitForTimeout(900)
    assert.equal(await shape(),'Yours'); assert.deepEqual(await choices(),['Off','Signature','Yours'])
    assert.deepEqual([lib.eq.on,lib.eq.bands],[true,lib.eq.own],'saved, it is kept')
    const made = [...lib.eq.own]
    if (phone) assert.equal(last('sound').watch,true)
    // Loud songs reach 2 dB above the limit; there is room for them, on the phone with every bell at rest too.
    if (phone) { await pick('Off'); assert.deepEqual([last('sound').quiet,...new Set(last('sound').gains)],[-2,0]) }
    else {
      const volume = page.getByRole('slider',{name:'Volume'}), was = await volume.inputValue()
      await volume.fill('1')
      assert(Math.abs(20*Math.log10(await page.evaluate(()=>playing.volume))+2)<.01,'at full volume the song is 2 dB below what it was')
      await volume.fill(was)
    }
    await pick('Signature')
    assert.deepEqual(lib.eq.bands,signature)
    assert.deepEqual(await values(),signature.map((v)=>Math.sign(v)*Math.round(Math.abs(v))))
    if (phone) assert.deepEqual(last('sound').gains,signature)
    // The song steps back by no more than it grows louder, so that a change is not only heard as a quieter song.
    if (phone) assert.equal(last('sound').quiet,-5.2)
    // Tuned from there, the choice itself stays what it is, and it can be undone.
    await glass('Kick').focus(); for (let i=0;i<4;i++) await page.keyboard.press('ArrowUp')
    await page.waitForTimeout(700)
    assert.equal(await shape(),'New'); assert.equal((await values())[1],10)
    if (phone) assert.equal(last('sound').gains[1],9.5)
    assert.deepEqual([lib.eq.bands,lib.eq.own],[signature,made],'neither Signature nor Yours has changed')
    await page.getByRole('button',{name:'Undo'}).click(); await page.waitForTimeout(700)
    assert.equal(await shape(),'Signature'); assert.deepEqual(await choices(),['Off','Signature','Yours'])
    // A name held down lets its part be heard alone, for as long as it is held; one right after the other too.
    const grab = async (name) => { await page.mouse.move(...await middle(page.getByRole('button',{name:'Hold to hear only: '+name}))); await page.mouse.down(); await page.waitForTimeout(400) }
    await grab('Bass')
    assert.equal(await page.locator('main .part.back').count(),3)
    if (phone) assert.deepEqual(last('sound').gains,[3,3,3,-20,-20,-20,-20,-20,-20,-20])
    await page.mouse.up()
    await grab('Voice')
    if (phone) assert.deepEqual(last('sound').gains,[-20,-20,-20,-20,-20,5,5,5,-20,-20])
    assert.equal(await page.locator('main .part.back').count(),3)
    await page.mouse.up(); await page.waitForTimeout(400)
    assert.equal(await page.locator('main .part.back').count(),0)
    if (phone) assert.deepEqual(last('sound').gains,signature,'let go, the music is back')
    assert.deepEqual(lib.eq.bands,signature,'and nothing has changed')
    await pick('Yours')
    assert.deepEqual(lib.eq.bands,made,'the shape made by hand is kept')
    if (engine==='chromium') {
      const [x,y] = await middle(glass('Clear'))
      for (let i=0;i<2;i++) { phone ? await page.touchscreen.tap(x,y) : await page.mouse.click(x,y); await page.waitForTimeout(60) }
      await page.waitForTimeout(200)
      assert.equal((await values())[7],0,'two quick presses empty the change')
    }
    await pick('Off')
    assert.deepEqual(await values(),flat)
    if (phone) assert.deepEqual(last('sound').gains,flat)
    await pick('Signature')
    assert.equal(lib.eq.on,true,'and that is kept')
    if (phone) {
      await page.getByRole('button',{name:'Home',exact:true}).last().click()
      await page.waitForTimeout(900)
      assert.equal(last('sound').watch,false,'the phone stops listening once the glasses are out of sight')
      await page.getByRole('button',{name:'Open player'}).click()
      await page.waitForTimeout(900)
    }
    assert.equal(await page.getByRole('button',{name:/equalizer/i}).count(),0,'it is found in the settings alone')
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log(engine,'sound passed')
} finally { await browser.close(); server.httpServer.close() }
