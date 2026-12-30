// Nothing looks chosen that was only scrolled past: a finger lights no row, and neither does a list that runs by
// under a resting mouse. A song that is pressed answers with the light. Run with `webkit` as the third argument for Safari's engine.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const engine = process.argv[3] || 'chromium'
const port = 43151 + (engine==='webkit')
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true},build:{outDir:process.env.DIST || 'dist'}})
const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true}))
const song = {id:'dz:1',title:'Risalah Hati',artist:'Dewa 19',album:'Bintang Lima',albumId:8,artistId:7,duration:200,art:'/icon.png'}
const answer = {
  home:{world:[],picked:[],indonesia:[],releases:[],like:[],artists:[],albums:[],playlists:[]},
  library:{rev:1,library:{history:[song],playlists:[{id:'m0aaaaaaaa',title:'Everything',tracks:Array.from({length:120},(_,i)=>({...song,id:'dz:'+(100+i),title:'Song '+i}))}]}}, save:{rev:2},
  lyrics:[{source:'LRCLIB',synced:true,lines:[{t:0,text:'Hidupku tanpa cintamu'}]}], lookup:null, words_ready:false, words_saved:null, portrait:'',
  resolve:{key:'none',duration:200,source:'YouTube Music'},
}
const lit = () => [...document.querySelectorAll('main li, main li .icon')].filter((e)=>e.checkVisibility() && getComputedStyle(e).backgroundColor!=='rgba(0, 0, 0, 0)').map((e)=>e.ariaLabel || e.innerText.split('\n')[0])
const under = () => [...document.querySelectorAll('main li')].filter((e)=>e.matches(':hover')).length
try {
  for (const layout of engine==='webkit' ? ['phone'] : ['phone','window']) {
    const phone = layout==='phone'
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone,isMobile:phone})
    page.setDefaultTimeout(9000)
    const errors = []
    page.on('pageerror',e=>errors.push(e.stack))
    const reply = (cmd)=>answer[cmd] ?? []
    await page.exposeFunction('reply',reply)
    if (phone) await page.addInitScript(()=>{
      window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
        const {cmd,args}=JSON.parse(raw)
        if(cmd==='expiry')return Date.now()+3e8
        if(cmd==='start')return void window.aftertoneState({id:args.queue[args.index].id,index:args.index,generation:args.generation,serial:args.generation,playing:true,time:0,duration:200})
        return reply(cmd==='aftertone'?args.cmd:cmd,args)
      }}}}
    })
    else await page.route('**/api/*',async r=>r.fulfill({json:reply(r.request().url().split('/').pop())}))
    await page.goto(`http://127.0.0.1:${port}/`)
    await page.locator('#search').waitFor()

    // Every rule for something pointed at waits for a mouse, whichever screen it belongs to.
    const loose = await page.evaluate(()=>{ const all=[]; const read=(rules)=>{ for(const r of rules){ if(r.selectorText?.includes(':hover') && !r.selectorText.startsWith(':where(.mouse)'))all.push(r.selectorText); if(r.cssRules)read(r.cssRules) } }; for(const s of document.styleSheets)read(s.cssRules); return all })
    if (!process.env.DIST) assert.deepEqual(loose.filter((s)=>!s.split(/,(?![^(]*\))/).every((x)=>!x.includes(':hover') || x.includes(':where(.mouse)'))),[],'no highlight without a mouse')

    if (phone) await page.getByRole('button',{name:'Library',exact:true}).last().click()
    await page.getByRole('button',{name:/Everything/}).first().click()
    const row = page.locator('main li').filter({hasText:'Song 6'}).first()
    await row.waitFor()
    await page.waitForTimeout(900)
    await row.evaluate((e)=>e.scrollIntoView({block:'center'}))
    await page.waitForTimeout(1100)
    const heart = await row.locator('.heart').boundingBox()
    const [x,y] = [heart.x+heart.width/2, heart.y+heart.height/2]
    const start = await page.locator('main').evaluate((m)=>m.scrollTop)
    const top = () => page.locator('main').evaluate((m)=>m.scrollTop)

    if (phone && engine==='chromium') {
      // A finger lands on a heart, rests a moment and scrolls.
      const cdp = await page.context().newCDPSession(page)
      const touch = (type,to)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:to===null?[]:[{x,y:to}]})
      await touch('touchStart',y)
      await page.waitForTimeout(250)
      assert.deepEqual(await page.evaluate(lit),[],'nothing lights under the finger')
      for (let i=1;i<=12;i++) { await touch('touchMove',y-i*14); await page.waitForTimeout(16); assert.deepEqual(await page.evaluate(lit),[],'nothing lights while it scrolls') }
      await touch('touchEnd',null)
      await page.waitForTimeout(400)
      assert(await top()-start>80,'the list moved')
      assert.deepEqual(await page.evaluate(lit),[],'nothing stays lit')
      assert.equal(await page.locator('main .heart.on').count(),0,'nothing was liked')
      assert.equal(await page.locator('main .after').count(),0,'no light without a tap')
    }
    if (phone) {
      // A tap likes the song, and leaves only the heart in colour.
      const next = page.locator('main li').filter({hasText:'Song 14'}).first()
      await next.evaluate((e)=>e.scrollIntoView({block:'center'}))
      await page.waitForTimeout(400)
      const at = await next.locator('.heart').boundingBox()
      await page.touchscreen.tap(at.x+at.width/2,at.y+at.height/2)
      await page.waitForTimeout(500)
      assert.equal(await page.locator('main .heart.on').count(),1)
      console.log(engine,'rows the browser itself calls pointed at after a tap:',await page.evaluate(under))
      assert.deepEqual(await page.evaluate(lit),[],'the row does not stay lit after a tap')
    } else {
      await page.mouse.move(x-300,y); await page.mouse.move(x-296,y)
      await page.waitForTimeout(300)
      assert.equal((await page.evaluate(lit)).length,1,'a mouse lights the row it points at')
      for (let i=0;i<8;i++) { await page.mouse.wheel(0,90); await page.waitForTimeout(40); if (i) assert.deepEqual(await page.evaluate(lit),[],'no row lights as the list runs by') }
      await page.waitForTimeout(700)
      assert(await top()-start>300,'the list moved')
      assert.equal(await page.evaluate(under),1)
      assert.deepEqual(await page.evaluate(lit),[],'nor when it stops under a mouse that rests')
      await page.mouse.move(x-290,y)
      await page.waitForTimeout(300)
      assert.equal((await page.evaluate(lit)).length,1,'the next movement points again')
      // A click leaves nothing behind, the keyboard still shows where it is.
      const at = await page.locator('main li:hover .heart').boundingBox()
      await page.mouse.move(at.x+at.width/2,at.y+at.height/2); await page.mouse.down(); await page.mouse.up()
      await page.mouse.move(700,860); await page.mouse.move(700,20)
      await page.waitForTimeout(500)
      assert.equal(await page.locator('main .heart.on').count(),1)
      assert.deepEqual(await page.evaluate(lit),[],'the clicked row does not stay lit')
      await page.keyboard.press('Tab')
      await page.waitForTimeout(300)
      assert.equal((await page.evaluate(lit)).length,1,'the row the keyboard is in is lit')
    }
    // A pressed song answers with the light: its row in a list, and in the queue until the light has passed.
    const press = async (node) => { const b = await node.boundingBox(); const at = [b.x+b.width*.4,b.y+b.height/2]; phone ? await page.touchscreen.tap(...at) : await page.mouse.click(...at) }
    const played = page.locator('main li').filter({hasText:'Song 20'}).first()
    await played.evaluate((e)=>e.scrollIntoView({block:'center'}))
    await page.waitForTimeout(400)
    await press(played.locator('.main'))
    await played.locator(':scope > .after.tabWave').waitFor({state:'attached',timeout:600})
    assert.equal(await page.locator('main .after').count(),1,'only the pressed row')
    await page.waitForTimeout(1300)
    assert.equal(await page.locator('main .after').count(),0,'the light goes by itself')
    if (phone) { await page.locator('.mini button').first().tap(); await page.waitForTimeout(1300) }
    await page.getByRole('button',{name:/^(Queue|Up next)/}).last().click()
    await page.waitForTimeout(1300)
    const queue = page.locator('.queue').filter({visible:true}), next = queue.locator('.row').filter({hasText:'Song 23'}).first()
    await press(next.locator('.go'))
    await page.waitForTimeout(200)
    assert.equal(await queue.locator('.row > .after').count(),1,'the pressed row in the queue is lit')
    assert.equal(+await next.evaluate((e)=>getComputedStyle(e).opacity),1,'and still there')
    await page.waitForTimeout(900)
    assert.equal((await queue.locator('.row strong').first().textContent()),'Song 24','the queue goes on after the pressed song')
    assert.deepEqual(errors,[])
    await page.close()
  }
  console.log('touch: PASS',engine)
} finally { await browser.close(); await new Promise(r=>server.httpServer.close(r)) }
