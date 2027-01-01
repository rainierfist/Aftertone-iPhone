import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const {chromium} = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const server = await preview({preview:{host:'127.0.0.1',port:43127,strictPort:true}})
const browser = await chromium.launch({channel:'msedge',headless:true})
try {
 const page = await browser.newPage({viewport:{width:2512,height:1344}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.stack))
 const albums = Array.from({length:18},(_,i)=>({id:String(i),title:'Title '+i,kind:'album',art:'/icon.png',subtitle:'Artist'}))
 const home = {world:[],picked:[],indonesia:[],releases:[],albums,playlists:[],artists:[],like:[]}
 let opens = 0
 await page.route('**/api/*',r=>{
   const cmd = r.request().url().split('/').pop()
   if(cmd==='album') opens++
   return r.fulfill({json:cmd==='library'?{rev:1,library:{}}:cmd==='home'?home:cmd==='album'?{...albums[0],tracks:[]}:[]})
 })
 await page.goto('http://127.0.0.1:43127/')
 const first = page.locator('article.melt').first()
 await first.hover({timeout:8000})
 await page.waitForTimeout(550)
 const bounds = await first.evaluate(el=>{
   const r=el.getBoundingClientRect(), p=el.parentElement.getBoundingClientRect()
   return {above:r.top-p.top,left:r.left-p.left,width:r.width,below:p.bottom-r.bottom,radius:getComputedStyle(el).borderRadius}
 })
 console.log(bounds)
 assert(bounds.above>10 && bounds.below>0 && bounds.left>0 && Math.abs(bounds.width-214)<1 && bounds.radius==='26px')
 const row = first.locator('..')
 // On a uniform backdrop the last few pixels must match the shadow-free row.
 for (const width of [390,2512]) {
   await page.setViewportSize({width,height:1000})
   await page.locator(width <= 760 ? '.app.phone' : '.app:not(.phone)').waitFor()
   const style = await page.addStyleTag({content:'article.melt { animation:none!important } div.tall { background:#7abda0!important }'})
   await row.scrollIntoViewIfNeeded()
   const b = await row.boundingBox()
   const clip = {x:Math.floor(b.x+50),y:Math.floor(b.y+b.height-6),width:260,height:5}
   const snap = () => page.screenshot({clip,animations:'disabled'})
   const actual = await snap()
   const clear = await page.addStyleTag({content:'article.melt { box-shadow:none!important }'})
   assert(actual.equals(await snap()),'Shadow reaches row boundary at '+width)
   await clear.evaluate(e=>e.remove())
   await style.evaluate(e=>e.remove())
   console.log('Clean row edge at',width)
 }
 await page.setViewportSize({width:2512,height:1344})
 await page.locator('.app:not(.phone)').waitFor()
 const left = ()=>row.evaluate(el=>el.scrollLeft)
 const box = await row.boundingBox()
 async function drag(x,to) {
   await page.mouse.move(x,box.y+120)
   await page.mouse.down()
   await page.mouse.move(to,box.y+120,{steps:10})
   await page.mouse.up()
 }
 await drag(930,300)
 const letGo = await left()
 assert(letGo>500)
 await page.waitForTimeout(250)
 assert(await left()>letGo+20,'A row glides on when it is let go')
 await page.mouse.click(700,box.y+120)
 const stood = await left(); await page.waitForTimeout(200)
 assert.equal(await left(),stood,'A press stops it')
 await row.evaluate(el=>el.scrollTo(400,0))
 await page.mouse.move(320,box.y+120); await page.mouse.down(); await page.mouse.move(1900,box.y+120,{steps:10})
 const gives = await row.evaluate(el=>parseFloat(el.style.translate))
 assert(gives>20 && gives<90,'A row gives a little at its end')
 await page.mouse.up(); await page.waitForTimeout(650)
 assert.equal(await row.evaluate(el=>getComputedStyle(el).translate),'none')
 assert.equal(await left(),0)
 assert(await row.isVisible(),'Dragging opens nothing')
 await first.locator('.open').click()
 await page.waitForTimeout(550)
 assert.equal(await row.isVisible(),false)
 assert(opens>=1)
 assert.deepEqual(errors,[])
 console.log('Row hover, both drag directions and click passed')
 await page.getByRole('button',{name:'Home',exact:true}).first().click()
 await page.locator('nav .tabWave').waitFor({state:'attached',timeout:1500})
 await page.locator('nav .tabWave').waitFor({state:'detached',timeout:3000})
 // The full player on a computer: ready beforehand, behind the dock, and never moved as a still picture of the page.
 const desk=await browser.newPage({viewport:{width:1360,height:860}})
 desk.on('pageerror',e=>errors.push(e.stack))
 const song={id:'dz:1',title:'Example',artist:'Drake',album:'Views',artistId:7,albumId:8,duration:195,art:'/icon.png'}
 await desk.route('**/api/*',r=>{
   const cmd = r.request().url().split('/').pop()
   return r.fulfill({json:cmd==='library'?{rev:1,library:{history:[song]}}:cmd==='home'?home:cmd==='portrait'||cmd==='cover_by'?'':cmd==='resolve'?{key:'none',duration:195}:cmd==='album'?{title:'Views',kind:'album',tracks:[]}:[]})
 })
 await desk.addInitScript(()=>{
   window.pictures=0
   const real=document.startViewTransition?.bind(document)
   if(real)document.startViewTransition=f=>{window.pictures++;return real(f)}
 })
 await desk.goto('http://127.0.0.1:43127/')
 const stage = desk.locator('.app > section')
 await stage.waitFor({state:'attached',timeout:8000})
 assert.equal(await stage.evaluate(el=>getComputedStyle(el).visibility),'hidden')
 await desk.locator('.acts .go').click()
 await desk.waitForFunction(()=>document.querySelectorAll('canvas').length===3)
 await desk.evaluate(()=>{window.canvases=[...document.querySelectorAll('canvas')]})
 await desk.getByRole('button',{name:'Open full view',exact:true}).click()
 await desk.waitForFunction(()=>document.querySelector('.app > section').getAnimations().some(a=>a.playState==='running'))
 // "Artist, album" share a row, with the sign level between them.
 const oneRow = el=>{
   const [artist,sign,album]=[...el.children].map(e=>e.getBoundingClientRect()), mid=r=>r.top+r.height/2
   return {names:[...el.querySelectorAll('button')].map(b=>b.textContent),level:Math.max(Math.abs(mid(sign)-mid(artist)),Math.abs(mid(album)-mid(artist))),inOrder:artist.right<sign.left && sign.right<album.left}
 }
 const deskRow = await desk.locator('.app > section .by').evaluate(oneRow)
 assert.deepEqual([deskRow.names,deskRow.inOrder],[['Drake','Views'],true])
 assert(deskRow.level<0.6,`The sign stands ${deskRow.level} px off the middle`)
 assert.deepEqual(await desk.locator('footer .song').evaluate(el=>[el.textContent.includes('Drake'),el.textContent.includes('Views')]),[true,false],'The mini player names the artist only')
 assert(await desk.evaluate(()=>{
   const r=document.querySelector('footer.glass').getBoundingClientRect()
   return !!document.elementFromPoint(r.left+r.width*.7,r.bottom-6)?.closest('footer')
 }),'The dock stays in front while the player moves')
 await desk.waitForFunction(()=>getComputedStyle(document.querySelector('main')).visibility==='hidden')
 await desk.mouse.move(8,400)
 await desk.getByRole('button',{name:'Home',exact:true}).first().click()
 await desk.locator('nav .tabWave').waitFor({state:'attached',timeout:1500})
 await desk.waitForFunction(()=>getComputedStyle(document.querySelector('.app > section')).visibility==='hidden' && getComputedStyle(document.querySelector('main')).opacity==='1')
 assert(await desk.evaluate(()=>[...document.querySelectorAll('canvas')].every((c,i)=>c===window.canvases[i])))
 assert.equal(await desk.evaluate(()=>window.pictures),0)
 assert.deepEqual(errors,[])
 console.log('Desktop player opened behind the dock, Home closed it, both kept their canvas')
 await desk.getByRole('button',{name:'Open full view',exact:true}).click()
 await desk.locator('.app.full').waitFor()
 await desk.locator('.app > section .by button',{hasText:'Views'}).click()
 await desk.locator('.app:not(.full) h1',{hasText:'Views'}).waitFor({timeout:4000})
 console.log('Desktop artist and album share a row, and the album opened from the player')
 await desk.close()
 const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 phone.on('pageerror',e=>errors.push(e.stack))
 await phone.addInitScript(()=>{
   const t = {title:'Example',artists:[{name:'Drake'}],video_id:'abcdef12345',duration_sec:195}
   window.calls=[]
   window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
     const {cmd,args} = JSON.parse(raw)
     calls.push({cmd,args})
     if(cmd==='aftertone' && /^(portrait|cover_by|photo)$/.test(args.cmd))return ''
     if(cmd==='aftertone' && args.cmd==='lookup')return {id:'dz:5',title:'Example',artist:'Drake',album:'Views',artistId:7,albumId:8,art:'',duration:195}
     if(cmd==='aftertone' && args.cmd==='spotify_page')return {url:'https://open.spotify.com/artist/3TVXtAsR1Inumwj472S9r4',name:'Drake',art:'',followers:1,listeners:1,story:'',plays:{},albums:[],tracks:[],related:[],appears:[],lists:[]}
     if(cmd==='expiry')return Date.now()+3*86400000-30000
     if(cmd==='library')return {rev:1,library:{}}
     if(cmd==='getYtmHome')return {shelves:[{tracks:[{...t,title:'Radio song',video_id:'abcdef98765'}],albums:Array.from({length:8},(_,i)=>({browse_id:'A'+i,title:'Album '+i,thumbnail_url:'/icon.png',year:2020}))}]}
     if(cmd==='searchYtMusic')return {playlists:[{playlist_id:'PL1',title:'Popular Indonesia'}],tracks:[t,{...t,title:'Other result',video_id:'abcdef12346'}]}
     if(cmd==='getYtmPlaylist')return {title:'Popular Indonesia',tracks:[t]}
     if(cmd==='start')window.aftertoneState({id:args.queue[0].id,index:0,generation:args.generation,serial:1,playing:true,time:0,duration:195})
     if(cmd==='lyrics')return ''
     if(cmd==='save')return {rev:2}
     return []
   }}}}
 })
 phone.setDefaultTimeout(5000)
 await phone.goto('http://127.0.0.1:43127/')
 // Nothing beyond the screen's edges may scroll or zoom the page: that once left the search bar under the clock.
 const still = async when=>{
   const over = await phone.evaluate(()=>{const e=document.scrollingElement;e.scrollTop=500;const at=e.scrollTop;e.scrollTop=0;return [at,e.scrollHeight-e.clientHeight,scrollY]})
   assert.deepEqual(over,[0,0,0],'The page can scroll '+when)
 }
 // The control really gets the tap, whatever lies over it unseen.
 const free = async (name,what)=>assert(await what.evaluate(el=>{
   const r=el.getBoundingClientRect(), hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)
   return r.top>=0 && r.bottom<=innerHeight && (el===hit || el.contains(hit))
 }),name+' cannot be tapped')
 assert.match(await phone.locator('meta[name=viewport]').getAttribute('content'),/maximum-scale=1, user-scalable=no/)
 assert.equal(await phone.evaluate(()=>getComputedStyle(document.documentElement).touchAction),'manipulation')
 const homeCanvas = phone.locator('[data-mobile-page="home"] canvas').first()
 await homeCanvas.evaluate(el => { window.homeCanvas = el })
 if (process.env.AFTERTONE_PREVIEW) {
   await phone.waitForTimeout(1400)
   await phone.screenshot({path:'phone-home.png'})
   const canvas=phone.locator('.deck canvas').first()
   const b=await canvas.boundingBox()
   assert(b.height>1.3*await canvas.evaluate(el=>el.parentElement.clientHeight))
   await phone.mouse.move(b.x+b.width*.68,b.y+b.height*.71)
   await phone.mouse.down()
   await phone.mouse.move(b.x+b.width*.68,b.y+b.height*.91,{steps:8})
   await phone.waitForTimeout(600)
   await phone.screenshot({path:'phone-tilt.png'})
   await phone.mouse.up()
 }
 await phone.getByRole('button',{name:'Search',exact:true}).click()
 await phone.locator('nav .tabWave').waitFor({state:'attached',timeout:1500})
 await phone.locator('nav .tabWave').waitFor({state:'detached',timeout:3000})
 await homeCanvas.waitFor({state:'hidden'})
 await phone.getByRole('button',{name:'Back',exact:true}).click()
 await homeCanvas.waitFor({state:'visible'})
 assert(await homeCanvas.evaluate(el => el === window.homeCanvas))
 await phone.getByRole('button',{name:'Search',exact:true}).click()
 await phone.waitForTimeout(1200)
 if (process.env.AFTERTONE_PREVIEW) await phone.screenshot({path:'phone-search.png'})
 const back = await phone.getByRole('button',{name:'Back',exact:true}).boundingBox()
 const forward = await phone.getByRole('button',{name:'Forward',exact:true}).boundingBox()
 assert(Math.abs(back.x + forward.x + forward.width - 390)<2)
 await phone.locator('#search').fill('Example')
 await phone.getByRole('button',{name:'Play Example by Drake'}).click()
 await phone.waitForFunction(()=>calls.some(c=>c.cmd==='queue'))
 const q = await phone.evaluate(()=>calls.find(c=>c.cmd==='queue').args.queue.map(t=>t.title))
 assert.deepEqual(q,['Example','Radio song'])
 const scrub = await phone.getByRole('slider',{name:'Seek in song'}).boundingBox()
 await phone.mouse.move(scrub.x+4,scrub.y+15)
 await phone.mouse.down()
 await phone.mouse.move(scrub.x+scrub.width*0.7,scrub.y+15,{steps:10})
 await phone.mouse.up()
 await phone.waitForFunction(()=>calls.some(c=>c.cmd==='seek' && c.args.time>120 && c.args.time<155))
 console.log('Mini-player drag and symmetric navigation passed')
 await phone.getByRole('button',{name:'Open player',exact:true}).click()
 const closePlayer = phone.getByRole('button',{name:'Close player',exact:true})
 await closePlayer.waitFor()
 const stageCanvas = phone.locator('section.phone .view canvas').first()
 await stageCanvas.evaluate(el => { window.stageCanvas = el })
 await closePlayer.click()
 await phone.waitForFunction(()=>document.querySelector('section.phone.closed')?.getAnimations().some(a=>a.playState==='running'))
 await phone.waitForFunction(()=>getComputedStyle(document.querySelector('section.phone.closed')).opacity==='0')
 await closePlayer.waitFor({state:'hidden'})
 await phone.getByRole('button',{name:'Open player',exact:true}).click()
 await closePlayer.waitFor()
 assert(await stageCanvas.evaluate(el => el === window.stageCanvas))
 await phone.waitForTimeout(600)
 await still('under the player')
 await free('Close player',closePlayer)
 await closePlayer.click()
 await closePlayer.waitFor({state:'hidden'})
 await phone.waitForTimeout(600)
 await still('behind the closed player')
 await free('Search field',phone.locator('#search'))
 await free('Search tab',phone.getByRole('button',{name:'Search',exact:true}))
 console.log('iPhone player reused its canvas across close and reopen; nothing scrolls away or hides under it')
 // The page and the player must never show through each other: how strongly the weaker of the two is seen, at worst.
 for (const name of ['Open player','Close player']) {
   const both = await phone.evaluate(async name=>{
     const seen=el=>getComputedStyle(el).visibility==='hidden' ? 0 : +getComputedStyle(el).opacity
     const main=document.querySelector('main'), player=document.querySelector('section.phone')
     document.querySelector(`[aria-label="${name}"]`).click()
     let worst=0
     for(const start=performance.now();performance.now()-start<700;){
       await new Promise(requestAnimationFrame)
       worst=Math.max(worst,Math.min(seen(main),seen(player)))
     }
     return worst
   },name)
   assert(both<0.25,`${name}: page and player both visible at ${both.toFixed(2)}`)
 }
 console.log('iPhone page and player never show through each other')
 // Safari can need half a second before the first frame. The motion has to be seen after that, not swallowed by it.
 for (const name of ['Open player','Close player']) {
   const seen = await phone.evaluate(async name=>{
     const main=document.querySelector('main'), player=document.querySelector('section.phone'), between=new Set()
     let inert=false
     document.querySelector(`[aria-label="${name}"]`).click()
     await new Promise(requestAnimationFrame)
     for(const t=performance.now();performance.now()-t<450;);
     for(const t=performance.now();performance.now()-t<700;){
       await new Promise(requestAnimationFrame)
       const o=+getComputedStyle(player).opacity
       if(o>0.02 && o<0.98)between.add(o)
       inert ||= main.inert
     }
     return {frames:between.size,inert,drawn:getComputedStyle(player).visibility}
   },name)
   assert(seen.frames>=3,`${name}: only ${seen.frames} frames of motion after a slow start`)
   assert(!seen.inert && seen.drawn==='visible',`${name}: nothing may be drawn anew for the motion`)
 }
 console.log('iPhone player motion survives a slow first frame')
 // The tab light may only grow and fade, which the screen does without the page, and colours change in one step.
 const light = await phone.evaluate(()=>{
   document.querySelector('.phoneDock nav .on').click()
   const moved=[...document.querySelectorAll('.tabWave, .tabWave *')].flatMap(e=>e.getAnimations()).flatMap(a=>a.effect.getKeyframes()).flatMap(Object.keys)
   return {moved:[...new Set(moved)].filter(k=>!['offset','computedOffset','easing','composite'].includes(k)).sort(),fade:getComputedStyle(document.documentElement).transitionDuration}
 })
 assert.deepEqual(light,{moved:['opacity','transform'],fade:'0s'})
 console.log('iPhone tab light runs without the page')
 // A song from YouTube came without its album; the catalogue filled it in. Its row stays in the lyrics view too.
 await phone.getByRole('button',{name:'Open player',exact:true}).click()
 await closePlayer.waitFor()
 for (const view of ['player','lyrics']) {
   if (view==='lyrics') await phone.locator('.panels').getByRole('button',{name:'Lyrics',exact:true}).click()
   const row = await phone.locator('.title .by').evaluate(oneRow)
   assert.deepEqual([row.names,row.inOrder],[['Drake','Views'],true],'In the '+view)
   assert(row.level<0.6,`${view}: the sign stands ${row.level} px off the middle`)
 }
 await phone.locator('.title .by button',{hasText:'Drake'}).tap()
 await phone.locator('.app:not(.full) [data-mobile-page="artist"] h1',{hasText:'Drake'}).waitFor()
 await phone.getByRole('button',{name:'Back',exact:true}).click()
 await phone.locator('.panels .on',{hasText:'Lyrics'}).waitFor()
 await closePlayer.click()
 await closePlayer.waitFor({state:'hidden'})
 console.log('iPhone artist and album share a row, and the artist opened from the player')
 await phone.getByRole('button',{name:'More for Example'}).click()
 await phone.getByRole('menuitem',{name:'Save offline'}).click()
 await phone.waitForFunction(()=>calls.some(c=>c.cmd==='download'))
 assert.deepEqual(errors,[])
 console.log('Phone search, radio and download action passed')
 await phone.locator('#search').fill('popular indonesia')
 await phone.getByRole('button',{name:'Playlists',exact:true}).click()
 await phone.getByText('Popular Indonesia',{exact:true}).first().click()
 await phone.waitForFunction(()=>calls.some(c=>c.cmd==='getYtmPlaylist' && c.args.id==='PL1'))
 await phone.locator('ol li:visible').first().waitFor()
 assert.deepEqual(errors,[])
 console.log('Playlist search and open passed')
 await phone.getByRole('button',{name:'Back',exact:true}).click()
 await phone.waitForFunction(()=>document.querySelector('#search')?.value==='popular indonesia')
 await phone.getByRole('button',{name:'Forward',exact:true}).click()
 await phone.locator('ol li:visible').first().waitFor()
 console.log('Back and forward restored the search and playlist')
 await phone.getByRole('button',{name:'Library',exact:true}).click()
 if (process.env.AFTERTONE_PREVIEW) {
   await phone.waitForTimeout(1200)
   await phone.screenshot({path:'phone-library.png'})
 }
 await phone.getByRole('button',{name:/^Settings/}).filter({hasText:'3d 0h 0m'}).click()
 await phone.getByRole('button',{name:/^App renewal/}).filter({hasText:'3d 0h 0m'}).click()
 await phone.getByText('Run refresh shortcut').click()
 await phone.waitForFunction(()=>calls.some(c=>c.cmd==='refresh'))
 await phone.getByText('Open SideStore').click()
 await phone.waitForFunction(()=>calls.some(c=>c.cmd==='sidestore'))
 await phone.getByRole('button',{name:'Home',exact:true}).click()
 await homeCanvas.waitFor({state:'visible'})
 assert(await homeCanvas.evaluate(el => el === window.homeCanvas))
 console.log('Home kept the same canvas through Back and tab navigation')
 // The photo behind Home fades in once, not again on every return.
 await phone.waitForFunction(()=>document.querySelector('[data-mobile-page="home"] .nativePortrait')?.style.animationName==='none')
 await phone.getByRole('button',{name:'Library',exact:true}).click()
 await homeCanvas.waitFor({state:'hidden'})
 await phone.getByRole('button',{name:'Home',exact:true}).click()
 await homeCanvas.waitFor({state:'visible'})
 assert.equal(await phone.evaluate(()=>document.querySelector('[data-mobile-page="home"] .nativePortrait').getAnimations().length),0)
 console.log('iPhone Home photo returns at once')
 assert.deepEqual(errors,[])
 console.log('Expiry display and both renewal commands passed')
} finally { await browser.close(); await server.close() }
