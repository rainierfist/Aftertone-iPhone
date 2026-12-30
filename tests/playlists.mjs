// A playlist's own cover, background and text; leaving it for good; and the side menu over a phone's player.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const server = await preview({preview:{host:'127.0.0.1',port:43133,strictPort:true}})
const track = (i,artist)=>({id:'dz:'+i,title:'Song '+i,artist,album:'Album',artistId:i,albumId:i,duration:200,art:'/icon.png'})
const made = new Date(2026,11,20,12).getTime().toString(36)+'abcdef'

async function run(engine,phone) {
 const name = `${engine} ${phone?'phone':'desktop'}`
 const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true}))
 try {
  const page = await browser.newPage(phone?{viewport:{width:390,height:844},hasTouch:true}:{viewport:{width:1500,height:900}})
  const errors=[], pictures=[], saves=[]
  page.on('pageerror',e=>e.message.startsWith('ResizeObserver') || errors.push(e.stack || e.message))
  page.setDefaultTimeout(9000)
  // The copy of a song has the same id: both rows must live side by side.
  const lists = [{id:made,title:'Late drive',tracks:[track(1,'A'),track(2,'B'),track(1,'A'),track(3,'C')]},{id:'0other',title:'Other',tracks:[track(4,'D')]}]
  const library = {history:[track(1,'A'),track(2,'B')],liked:[track(2,'B')],playlists:lists}
  let rev = 1
  const reply = (cmd,args)=>{
    if (cmd==='picture') { pictures.push(args); return args.data ? '/icon.png?'+pictures.length : '' }
    if (cmd==='save') { saves.push(args.changes); return {rev:++rev} }
    return cmd==='library'?{rev,library:rev===1?library:null}:cmd==='home'?{world:[],picked:[],indonesia:library.history,releases:[],like:[],artists:[],albums:[],playlists:[]}:cmd==='portrait'?'':[]
  }
  await page.route('**/api/*',r=>r.fulfill({json:reply(r.request().url().split('/').pop(),r.request().postDataJSON()??{})}))
  if (phone) {
    await page.exposeFunction('reply',reply)
    await page.addInitScript(()=>{ window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
      const {cmd,args}=JSON.parse(raw)
      if (cmd==='aftertone') return reply(args.cmd,args)
      if (cmd==='start') { window.serial=(window.serial??0)+1; window.aftertoneState({id:args.queue[args.index].id,index:args.index,generation:args.generation,serial:window.serial,rate:0,playing:false,time:9,duration:200}) }
      return ['library','picture','save'].includes(cmd) ? reply(cmd,args) : []
    }}}} })
  }
  await page.goto('http://127.0.0.1:43133/')
  const button = (label,within=page)=>within.getByRole('button',{name:label,exact:true})
  const bar = page.locator(phone?'.phoneDock':'.edge')
  // Follows a value frame by frame while something moves.
  const watch = read=>page.evaluate(`window.seen=[];window.on=true;(function f(){if(!window.on)return;window.seen.push((${read})());requestAnimationFrame(f)})()`)
  const seen = ()=>page.evaluate(()=>{ window.on=false; return window.seen })
  const between = list=>new Set(list.filter(v=>v>.02&&v<.98).map(v=>v.toFixed(2))).size

  await button('Library',bar).click()
  await page.locator('.row',{hasText:'Late drive'}).click()
  await page.getByText('4 songs, 13 min · Made 20 December 2026').waitFor()
  assert.equal(await page.locator('ol li:visible').count(),4)

  await button('Edit details').click()
  for (const [label,kind] of [['Choose a cover photo','cover'],['Choose a background photo','back']]) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'),button(label).click()])
    await chooser.setFiles('public/artists/the-weeknd-1.webp')
    await button(`Remove the ${kind==='back'?'background':'cover'} photo`).waitFor()
  }
  await page.locator('textarea').fill('Windows down.')
  await page.locator('header').getByText('Windows down.').waitFor()
  assert(pictures.length===2 && pictures.every(p=>p.data.startsWith('/9j/') && !p.old),'both photos reach the app as JPEG')
  await page.waitForFunction(()=>[...document.querySelectorAll('.back')].some(e=>[e,...e.querySelectorAll('*')].some(n=>getComputedStyle(n).backgroundImage.includes('icon.png?2')||/icon\.png\?2|^blob:/.test(n.src??'')))) // the photo itself, or its sharpened copy
  await button('Remove the background photo').click()
  await button('Remove the background photo').waitFor({state:'detached'})
  assert.deepEqual(pictures[2],{data:'',old:'/icon.png?2'})
  await page.waitForTimeout(900)
  const kept = saves.findLast(s=>s.playlists).playlists[0]
  assert(kept.cover==='/icon.png?1' && kept.back==='' && kept.detail==='Windows down.')
  await button('Edit details').click()
  await page.locator('textarea').waitFor({state:'detached'})
  console.log(name,'playlist photos and text passed')

  // A song goes with all its copies, and their rows fade instead of vanishing.
  await page.locator('ol li:visible').first().getByRole('button',{name:/^More/}).click()
  await watch(`()=>Math.min(1,...[...document.querySelectorAll('.pageView:not([hidden]) ol li')].map(e=>+getComputedStyle(e).opacity))`)
  await page.getByRole('menuitem',{name:'Remove from this playlist'}).click()
  await page.waitForFunction(()=>document.querySelectorAll('.pageView:not([hidden]) ol li').length===2)
  assert(between(await seen())>=2,'the row fades out')

  const erase = page.locator('.remove')
  await erase.click()
  await page.waitForTimeout(500)
  await watch(`()=>+getComputedStyle([...document.querySelectorAll('.pageView:not([hidden]):not(.left)')].at(-1)).opacity`)
  await erase.click()
  await page.locator('.row',{hasText:'Late drive'}).waitFor({state:'attached'}) // the library shows it first
  await page.locator('.row',{hasText:'Late drive'}).waitFor({state:'detached'}) // and then closes the gap
  assert(between(await seen())>=4,'the library fades in')
  assert.deepEqual(pictures.at(-1),{data:'',old:'/icon.png?1'})
  await button('Back',page.locator('header')).first().evaluate(e=>e.click())
  await page.waitForTimeout(700)
  assert.equal(await page.getByText('Made 20 December 2026').count(),0,'nothing leads back to a deleted playlist')
  console.log(name,'playlist removal passed')

  if (phone) {
    await page.locator('[aria-label^="Play Song 2"]').first().evaluate(e=>e.click())
    await page.locator('.mini .open').click()
    await page.waitForTimeout(900)
    const edge = page.locator('.edge')
    await edge.dispatchEvent('pointerdown',{clientX:5,clientY:400,buttons:1})
    await edge.dispatchEvent('pointermove',{clientX:60,clientY:400,buttons:1})
    await page.waitForTimeout(600)
    await page.evaluate(()=>{ window.steps=[]; window.on=true;(function f(){ if(!window.on)return
      const menu=document.querySelector('.edge > nav'), box=menu.getBoundingClientRect()
      window.steps.push({light:!!menu.querySelector('.tabWave'),left:Math.round(box.left),seen:getComputedStyle(menu).visibility==='visible',
        page:+getComputedStyle(document.querySelector('main')).opacity*(document.querySelector('[data-mobile-page="liked"]')?1:0)})
      requestAnimationFrame(f) })() })
    await button('Liked',edge).click()
    await page.waitForTimeout(1300)
    const steps = await page.evaluate(()=>{ window.on=false; return window.steps })
    const light = steps.findIndex(s=>s.light), arrived = steps.findIndex(s=>s.page>.95), leaving = steps.findIndex((s,i)=>i>light&&s.left<14)
    assert(light>=0 && light<arrived,'the light starts before the page is there')
    assert(arrived<=leaving,'the menu waits for the page')
    assert(new Set(steps.slice(leaving).filter(s=>s.seen).map(s=>s.left)).size>=5,'the menu slides out')
    assert(!steps.at(-1).seen && steps.at(-1).left<-60)
    console.log(name,'side menu light, page and slide passed')
  }
  assert.deepEqual(errors,[])
 } finally { await browser.close() }
}
// One after another: side by side they slow each other down until a fade has no frames to count.
try { for (const [engine,phone] of [['chromium',false],['chromium',true],['webkit',true]]) await run(engine,phone) }
finally { server.httpServer.close() }
