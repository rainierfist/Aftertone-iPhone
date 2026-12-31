// Typing a search, the arrows through every place visited, and a page that never stands still for a new photo.
// Run with `webkit` as the third argument for Safari's engine; `phone` or `window` as the fourth picks one layout.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const engine = process.argv[3] || 'chromium', only = process.argv[4]
const port = 43131 + (engine==='webkit') + 2*(only==='window')
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true}})
const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true}))
const song = {id:'dz:1',title:'Risalah Hati',artist:'Dewa 19',album:'Bintang Lima',albumId:8,artistId:7,duration:200,art:'/icon.png'}
const answer = {
  home:{world:[],picked:[],indonesia:[],releases:[],like:[],artists:[],albums:[],playlists:[]},
  search:{tracks:[song],artists:[],albums:[]}, spotify_page:{url:'https://open.spotify.com/artist/48bKH1ugFBhERC1rdojP9d',name:'Dewa 19',art:'/figures/0.webp',tracks:[song],plays:{},albums:[],related:[],appears:[],lists:[],story:'',followers:1,listeners:1},
  album:{title:'Bintang Lima',kind:'Album',subtitle:'Dewa 19',tracks:[song],art:'/icon.png'},
  library:{rev:1,library:{history:[{...song,id:'dz:9',artist:'Tulus',artistId:3}],playlists:[{id:'m0aaaaaaaa',title:'Everything',tracks:Array.from({length:500},(_,i)=>({...song,id:'dz:'+(100+i),title:'Song '+i}))}]}}, save:{rev:2},
  lyrics:[{source:'LRCLIB',synced:true,lines:[{t:0,text:'Hidupku tanpa cintamu'}]}], lookup:null, words_ready:false, words_saved:null,
  resolve:{key:'none',duration:200,source:'YouTube Music'},
}
try {
  for (const layout of ['phone','window'].filter(l=>only ? l===only : l==='phone' || engine!=='webkit')) {
    const phone = layout==='phone'
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone})
    page.setDefaultTimeout(9000)
    const errors = [], asked = []
    page.on('pageerror',e=>errors.push(e.stack))
    // Nobody is found on this figure, which takes the finder longest.
    const reply = (cmd,args)=>{ asked.push([cmd,args.query]); return cmd==='portrait' ? (args.name==='Dewa 19' ? '/figures/0.webp' : '') : answer[cmd] ?? [] }
    await page.exposeFunction('reply',reply)
    if (phone) await page.addInitScript(()=>{
      window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
        const {cmd,args}=JSON.parse(raw)
        if(cmd==='expiry')return Date.now()+3e8
        if(cmd==='faces'){await new Promise(r=>setTimeout(r,60));return {hair:0.75,faces:[]}}
        if(cmd==='start')return void window.aftertoneState({id:args.queue[args.index].id,index:args.index,generation:args.generation,serial:args.generation,playing:true,time:0,duration:200})
        return reply(cmd==='aftertone'?args.cmd:cmd,args)
      }}}}
    })
    else await page.route('**/api/*',async r=>r.fulfill({json:reply(r.request().url().split('/').pop(),JSON.parse(r.request().postData()||'{}'))}))
    await page.addInitScript(()=>{
      window.still=[]; let last=performance.now()
      const c=new MessageChannel(); c.port1.onmessage=()=>{const n=performance.now(); if(n-last>150)window.still.push(Math.round(n-last)); last=n; setTimeout(()=>c.port2.postMessage(0),4)}; c.port2.postMessage(0)
    })
    await page.goto(`http://127.0.0.1:${port}/`)
    const button = (name,root=page)=>root.getByRole('button',{name,exact:true})
    const field = page.locator('#search'), clear = button('Clear search')
    await field.waitFor()
    await page.waitForTimeout(1500)

    // A pause after a space, long enough for the search to go out.
    assert.equal(await clear.count(),0)
    await field.click()
    await field.pressSequentially('dewa ')
    await page.waitForTimeout(700)
    assert.equal(await field.inputValue(),'dewa ','the space stays')
    const before = asked.filter(([c])=>c==='search').length
    await field.pressSequentially('19')
    assert.equal(await field.inputValue(),'dewa 19')
    await page.waitForTimeout(700)
    assert.equal(asked.findLast(([c])=>c==='search')[1],'dewa 19')
    assert.equal(before,1,'the space itself is no new search')
    const [box,row] = [await clear.boundingBox(),await page.locator('form.glass').first().boundingBox()]
    assert(box.width>=44 && box.height>=44 && box.x+box.width<=row.x+row.width+1,'the clear button is big enough and inside the bar')
    if (process.env.AFTERTONE_PREVIEW) await page.screenshot({path:`places-${layout}-typed.png`})
    await clear.click()
    assert.equal(await field.inputValue(),'')
    assert(await field.evaluate(e=>e===document.activeElement),'the field keeps the keyboard')
    await clear.waitFor({state:'detached'})
    await page.getByText(/paste a/).first().waitFor()
    await field.pressSequentially('dewa 19')
    await page.waitForTimeout(700)
    console.log(engine,layout,'spaces stay and one tap clears the search')

    // Search, player, lyrics, album: and back the same way.
    await page.evaluate(()=>{window.still.length=0})
    await page.getByRole('button',{name:'Play Risalah Hati by Dewa 19'}).click()
    if (!phone) await button('Dewa 19').first().click()
    await page.waitForFunction(()=>localStorage.heads?.includes('/figures/0.webp'),null,{timeout:20000})
    const still = await page.evaluate(()=>window.still)
    assert(Math.max(0,...still)<900,`the page stood still for ${still} ms after a new song`)
    console.log(engine,layout,'a new song and its photo held the page up for at most',Math.max(0,...still),'ms')
    if (!phone) await button('Back',page.locator('header')).click()
    const [open,shut] = phone ? ['Open player','Close player'] : ['Open full view','Close full view']
    const player = phone ? button(shut) : page.locator('.modes').getByRole('button',{name:shut,exact:true})
    const lyrics = page.locator('.panels .on',{hasText:'Lyrics'})
    const on = async what=>{
      await page.waitForTimeout(900)
      const now = [await page.locator('.app').evaluate(e=>e.classList.contains('full')) ? 'player' : 'page', await page.locator('.pageView:not([hidden]):not(.left)').evaluate(e=>e.innerText.includes('BINTANG LIMA')||[...e.querySelectorAll('h1')].some(h=>/bintang lima/i.test(h.getAttribute('aria-label')||h.textContent))?'album':'search')]
      assert.deepEqual(now,what)
      if (phone && what[0]==='player') assert(await lyrics.count(),'the player shows the lyrics again')
      if (what.join()==='page,search') assert.equal(await field.inputValue(),'dewa 19')
    }
    await on(['page','search'])
    await button(open).click()
    if (phone) await page.locator('.panels').getByRole('button',{name:'Lyrics',exact:true}).click()
    await on(['player','search'])
    await page.locator('section .by button',{hasText:'Bintang Lima'}).first().click()
    await on(['page','album'])
    const arrow = name=>button(name,page.locator('header')).first().click()
    await arrow('Back'); await on(['player','search'])
    if (phone) await player.click(); else await arrow('Back') // a phone's player lies over the arrows
    await on(['page','search'])
    await arrow('Forward'); await on(['player','search'])
    if (!phone) { await arrow('Forward'); await on(['page','album']); await arrow('Back'); await on(['player','search']) }
    await player.click(); await on(['page','search'])
    await arrow('Back')
    await page.locator('[data-page="0"]:not([hidden])').waitFor()
    assert(await button('Back',page.locator('header')).first().isDisabled(),'nothing lies before the first page')
    // Two quick steps end where they should.
    await arrow('Forward'); await arrow('Forward'); await on(['player','search'])
    console.log(engine,layout,'the arrows follow every place, the player and its lyrics included')

    // A long playlist opens with its first songs and has them all soon after.
    await player.click()
    await page.waitForTimeout(700)
    await button('Library').click()
    await page.locator('.row',{hasText:'Everything'}).click()
    await page.locator('ol li:visible',{hasText:'Song 0'}).first().waitFor()
    await page.waitForFunction(()=>document.querySelectorAll('.pageView:not([hidden]):not(.left) ol li').length===500)
    assert.deepEqual(errors,[])
    console.log(engine,layout,'a playlist of 500 songs is whole')
    await page.close()
  }
} finally { await browser.close(); await server.close() }
