// A search shows the songs as they were officially released, artists one by one, and never says where anything comes
// from. The equalizer's button closes what it opened. `webkit` as the third argument is Safari's engine.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const engine = process.argv[3] || 'chromium'
const port = 43181 + (engine==='webkit')
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true}})
const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true}))
const song = (id,title,album,more={})=>({id,title,artist:'Dewa 19',album,albumId:null,artistId:12799,duration:333,art:'/icon.png',...more})
const quick = [song('dz:1','Aku Milikmu','Aku Milikmu',{albumId:5}),song('dz:2','Pupus','Cintailah Cinta',{albumId:6})]
const right = [song('dz:2','Pupus','Cintailah Cinta',{albumId:6}),song('dz:1','Aku Milikmu','Format Masa Depan',{albumUrl:'https://open.spotify.com/album/4eEU7HKuOnfbovQM9mISBy'})]
const artist = {kind:'artist',id:12799,title:'Dewa 19',subtitle:'Artist',art:'/icon.png'}
const pair = {kind:'artist',id:99,title:'Travis Scott & Kodak Black',subtitle:'Artist',art:'https://cdn-images.dzcdn.net/images/artist//500x500-000000-80-0-0.jpg'}
const HOME = 'https://open.spotify.com/', ID = {dewa:'48bKH1ugFBhERC1rdojP9d',album:'4eEU7HKuOnfbovQM9mISBy',love:'6ifjItwHx7S2mhoX6tWSlK'}
const long = Array.from({length:25},(_,i)=>song('sp:'+i,'Panjang '+i,'Panjang',{albumUrl:HOME+'album/'+ID.album}))
const cards = [{kind:'artist',title:'Dewa 19',subtitle:'Artist',art:'/icon.png',url:HOME+'artist/'+ID.dewa},{kind:'artist',title:'Ari Lasso',subtitle:'Artist',art:'/icon.png',url:HOME+'artist/'+ID.love},{kind:'album',title:'Format Masa Depan',subtitle:'Dewa 19',art:'/icon.png',date:'1994',url:HOME+'album/'+ID.album}]
const answer = {
  home:{world:[],picked:[],indonesia:quick,releases:[],like:[],artists:[],albums:[],playlists:[]},
  library:{rev:1,library:{history:quick,playlists:[],recent:[pair,artist]}}, save:{rev:2}, lookup:null, words_ready:false, words_saved:null, portrait:'',
  lyrics:[0,1].map((n)=>({source:['Better Lyrics','LRCLIB'][n],synced:true,lines:[{t:0,text:'Aku milikmu'}]})),
  search:{artists:[artist],tracks:quick,albums:[{kind:'album',id:5,title:'Aku Milikmu',subtitle:'Dewa 19',art:'/icon.png'}],playlists:[]}, spotify_cards:cards, settle:{tracks:right,people:{'Dewa 19':'2ZzHQVTBSqrqnlTWCMXgfv'}},
  artist:{id:12799,name:'Dewa 19',art:'/icon.png',fans:350,tracks:quick,albums:[],related:[]}, about:{audience:'',plays:[],videos:[]},
  playlists:[{kind:'playlist',id:4,title:'Another list',subtitle:'someone',art:'/icon.png'}],
  resolve:{key:'none',duration:333,source:'YouTube Music',codec:'Opus',kbps:134}, open_link:{kind:'Album',title:'Format Masa Depan',subtitle:'Dewa 19',detail:'1994',art:'/icon.png',tracks:[right[1]]},
}
const failed = []
const check = (ok,what)=>{ if (!ok) failed.push(what); console.log(ok?'  ok ':'  FAILED ',what) }
try {
  await Promise.all(['phone','window'].map(async (layout)=>{
    const phone = layout==='phone', on = `${layout}: `
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1360,height:860},hasTouch:phone,isMobile:phone})
    page.setDefaultTimeout(12000)
    const errors = [], asked = []
    let slow = 900
    page.on('pageerror',e=>errors.push(e.stack))
    const reply = async (cmd,args)=>{
      asked.push([cmd,args])
      if (cmd==='official') { await new Promise(r=>setTimeout(r,slow)); return args.query==='reda' ? [] : args.query==='semua' ? long.map(({id})=>({id})) : [{id:'1'}] }
      if (cmd==='search' && args.query==='reda') return {...answer.search,artists:[{...artist,id:6,title:'Reda',art:''}]}
      if (cmd==='portrait' && args.name==='Reda') { await new Promise(r=>setTimeout(r,1500)); return '/icon.png' }
      if (cmd==='search' && args.query==='dewa 19 live') return {...answer.search,artists:[artist,{...artist,id:77},{...artist,id:78,title:'Dewa'},{...artist,id:79}]}
      if (cmd==='search' && args.query==='pupus') return {...answer.search,artists:[{...artist,id:5,title:'Pupus'}]}
      if (cmd==='spotify_cards' && !args.found.length) return []
      if (cmd==='official_cards') return /pupus|live/.test(args.query) ? [] : /cintailah/i.test(args.query) ? [{kind:'album',id:ID.love,title:'Cintailah Cinta',by:'Dewa'}] : [{}]
      if (cmd==='official_songs') return /panjang/.test(args.query) ? long.map(({id})=>({id})) : []
      if (cmd==='settle' && args.rows.length===1 && args.query==='panjang') return {tracks:[...long.slice(0,6),...quick],people:{}}
      if (cmd==='settle' && args.rows.length>1) return {tracks:[...long,...quick],people:{}}
      if (cmd==='spotify_page') throw new Error('no answer')
      return cmd in answer ? answer[cmd] : []
    }
    await page.exposeFunction('reply',reply)
    if (phone) await page.addInitScript(()=>{ window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
      const {cmd,args}=JSON.parse(raw)
      if(cmd==='expiry')return Date.now()+3e8
      if(cmd==='start'){ const id=args.queue[args.index].id; setTimeout(()=>window.aftertoneState({id,index:args.index,generation:args.generation,serial:args.generation,playing:true,time:1,rate:1,duration:333,videoId:'abc',sound:{codec:'Opus',kbps:134}}),50); return true }
      return reply(cmd==='aftertone'?args.cmd:cmd,args)
    }}}} })
    else await page.addInitScript(()=>{
      window.isTauri=true
      window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback:()=>1,invoke:async(cmd,{cmd:c,args}={})=>cmd==='api'?reply(c,args):null}
    })
    // Everything that can be read on the page now: its words, and what buttons say of themselves.
    const NAMES = /deezer|youtube|sound ?cloud|better lyrics|lrclib|yt-dlp/i
    const clean = async (where)=>{
      const said = await page.evaluate(()=>[document.body.innerText,...[...document.querySelectorAll('[aria-label],[title],[placeholder]')].flatMap(e=>['aria-label','title','placeholder'].map(k=>e.getAttribute(k) ?? ''))].join('\n'))
      check(!NAMES.test(said),`${on}no source is named ${where}${NAMES.test(said)?': '+said.match(new RegExp('.*('+NAMES.source+').*','i'))[0]:''}`)
    }
    const shown = page.locator('.pageView:not([hidden]):not(.left)')
    const press = (name)=>shown.getByRole('button',{name,exact:true}).first().click()
    const titles = ()=>shown.locator('ol .title').allInnerTexts()
    await page.goto(`http://127.0.0.1:${port}/`)
    await page.locator('.deck canvas').first().waitFor(); await page.waitForTimeout(1200)
    await clean('at home')

    await page.locator('#search').click(); await page.waitForTimeout(700)
    const recent = await shown.innerText()
    check(recent.includes('Dewa 19') && !recent.includes('Kodak'),on+'two names listed as one artist are not among the recent searches')
    slow = 1700; await page.locator('#search').fill('aku milikmu')
    // A song of one's own with just this title is there at once, and the official ones line up behind it.
    await shown.locator('ol .title').first().waitFor()
    check((await titles()).join()==='Aku Milikmu',on+'one\'s own song is there at once')
    await shown.locator('ol .title').nth(1).waitFor(); await page.waitForTimeout(400); slow = 900
    check((await titles()).join()==='Aku Milikmu,Pupus',on+'and stays where it is, each song once')
    if (!phone) check(await shown.locator('ol').innerText().then(t=>t.includes('Format Masa Depan')),on+'with the official album')
    await shown.locator('article',{hasText:'Format Masa Depan'}).waitFor()
    const there = async ()=>(await shown.locator('article strong').allInnerTexts()).join()
    check((await there()).endsWith('Format Masa Depan,Dewa 19,Ari Lasso') && !(await there()).includes('Aku Milikmu'),on+'and then the official albums and artists: '+await there())
    const pills = async ()=>(await shown.locator('.tabs .pill').allInnerTexts()).map(t=>t.trim()).join()
    check(await pills()==='All,Songs,Artists,Albums,Playlists,Videos,Dig deeper',on+'the choices: '+await pills())
    await press('Dig deeper'); await page.waitForTimeout(600)
    check(await pills()==='All,Songs,Artists,Albums,Playlists,Videos,Dig deeper,'+(phone?'Live and covers,Downloads':'Live and covers,Remixes and rarities,Your files'),on+'and further down: '+await pills())
    const last = await shown.locator('.tabs .pill').last().boundingBox()
    check(last.x>=0 && last.x+last.width<=(phone?390:1360),on+'the last of them is in sight')
    await clean('in a search')
    await press('Live and covers'); await page.waitForTimeout(400)
    check(asked.some(([c,a])=>c==='search_source' && a.source==='youtube') || asked.some(([c])=>c==='searchYouTube'),on+'one of them searches there')
    await press('Dig deeper'); await page.waitForTimeout(500)
    check(await shown.locator('.tabs .on').innerText()==='All' && (await pills()).endsWith('Dig deeper'),on+'folded away, the search is everything again')
    await press('Playlists'); await shown.locator('.note:not([inert])',{hasText:'some others'}).waitFor(); await clean('when the official playlists do not come')
    await press('All'); await page.waitForTimeout(500)

    // A long official list leaves out what only others know, and is asked for again when it gave way to another search.
    await page.locator('#search').fill('panjang'); await shown.locator('li',{hasText:'Panjang 24'}).waitFor(); await page.waitForTimeout(600)
    check(!(await titles()).some(t=>/Pupus|Milikmu/.test(t)) && (await titles()).length===25,on+'a long list is official down to its end: '+(await titles()).length)

    // So does a first page full of them that has nothing more behind it. Their covers would be put right one by one.
    await page.locator('#search').fill('semua'); await shown.locator('li',{hasText:'Panjang 24'}).waitFor(); await page.waitForTimeout(1600)
    check(!(await titles()).some(t=>/Pupus|Milikmu/.test(t)) && (await titles()).length===25,on+'also when there is nothing beyond the first page: '+(await titles()).length)

    // The search is left while a photo of its artist is still looked for.
    await page.locator('#search').fill('reda'); await shown.locator('.star',{hasText:'Reda'}).waitFor(); await page.waitForTimeout(300)
    await page.locator('#search').fill(''); await page.waitForTimeout(2200)
    check(!errors.length,on+'a photo that comes too late asks nothing of an artist who is gone '+(errors[0] ?? '').split('\n')[0])

    // The songs are official when they come, and nothing on show moves from then on, whatever arrives later.
    await page.locator('#search').fill('lagu dewa'); await page.evaluate(()=>{ window.jumps = []; window.firsts = ''; const was = new Map(); window.watching = true
      const look = ()=>{ const v = document.querySelector('.pageView:not([hidden]):not(.left)'), on = [...v.querySelectorAll('ol li, section h2')].filter(e=>!e.closest('[inert]') && getComputedStyle(e).position!=='absolute')
        const fresh = on[0]?.querySelector('.title')?.innerText==='Pupus'
        if (fresh) { const names = on.map(e=>e.querySelector('.title')?.innerText).filter(Boolean).join(); firsts ||= names; on.forEach((e)=>{ const k = e.querySelector('.title')?.innerText ?? e.innerText, y = e.offsetTop + e.offsetParent.offsetTop; if (was.has(k) && Math.abs(was.get(k)-y)>1) jumps.push(k+' '+(y-was.get(k))); was.set(k,y) }) }
        if (watching) requestAnimationFrame(look) }; look() })
    await shown.locator('article',{hasText:'Format Masa Depan'}).first().waitFor(); await page.waitForTimeout(1500)
    const [firsts,jumps] = await page.evaluate(()=>{ watching = false; return [firsts,jumps] })
    check(firsts==='Pupus,Aku Milikmu',on+'the songs come in the official order from the start: '+firsts)
    check(!jumps.length,on+'nothing on show moves once it is there '+jumps.slice(0,3))

    // Several artists of one name lead to one page, so one of them is enough. Two would break the row.
    await page.locator('#search').fill('dewa 19 live'); await shown.locator('.star').waitFor(); await page.waitForTimeout(900)
    const alike = await shown.locator('section',{hasText:'Artists'}).last().locator('article strong').allInnerTexts()
    check(alike.join()==='Dewa' && !errors.length,on+'artists of the same name are shown once: '+alike.join())

    // Someone unknown who has the name of the song asked for does not stand on top of it.
    await page.locator('#search').fill('pupus'); await shown.locator('.star').waitFor({state:'detached',timeout:4000}).catch(()=>{}); await page.waitForTimeout(700)
    check(await shown.locator('.star').count()===0,on+'an artist who only shares the song\'s name is not on top')

    // A song was started before the official order came: nothing moves under the pointer.
    slow = 2500
    await page.locator('#search').fill('aku milik'); await page.waitForTimeout(1700)
    await page.waitForFunction(()=>document.querySelector('.pageView:not([hidden]):not(.left) ol .title')?.innerText==='Aku Milikmu')
    await shown.locator('ol button.main').first().click(); await page.waitForTimeout(1600)
    check((await titles()).join()==='Aku Milikmu,Pupus',on+'when Spotify is slow the quick answer comes first, and its songs stay where they are')
    if (!phone) check((await shown.locator('ol').first().innerText()).includes('Format Masa Depan'),on+'put right in their place')
    await clean('while a song plays')

    // Its album opens where it was released.
    await page.locator('#search').fill('aku milikmu'); await page.waitForTimeout(1200)
    await shown.locator('li',{hasText:'Aku Milikmu'}).locator('.dots').click()
    await page.getByRole('menuitem',{name:'Go to album'}).click()
    await shown.locator('header h1, header .name',{hasText:/format/i}).first().waitFor()
    check(asked.some(([c,a])=>c==='open_link' && a.url.endsWith('4eEU7HKuOnfbovQM9mISBy')),on+'the album opens as it was released')
    await clean('on an album')
    await page.locator('#search').fill('aku milikmu'); await page.waitForTimeout(1200)
    const pupus = shown.locator('li',{hasText:'Pupus'}).locator('.dots'); await pupus.scrollIntoViewIfNeeded(); await page.waitForTimeout(500); await pupus.click(); await page.getByRole('menuitem',{name:'Go to album'}).click(); await page.waitForTimeout(700)
    check(asked.some(([c,a])=>c==='open_link' && a.url.endsWith(ID.love)),on+'one known by name only is looked up there')

    await shown.getByRole('button',{name:'Dewa 19'}).first().click().catch(()=>{})
    await page.locator('#search').fill('dewa 19'); await shown.locator('.star .who').click()
    await shown.locator('.rest').waitFor(); await page.waitForTimeout(1600)
    check(!/fans\b(?! also)/i.test(await shown.innerText()),on+'an artist nobody has numbers for shows none: '+(await shown.locator('dl').innerText()).replace(/\s+/g,' '))
    await clean('on an artist')

    if (!phone) {
      const sound = page.getByRole('button',{name:'Equalizer and quality'}), here = ()=>shown.innerText()
      await sound.click(); await page.waitForTimeout(700)
      check(/plays in|on this pc/i.test(await here()),on+'the equalizer opens'); await clean('beside the equalizer')
      await sound.click(); await page.waitForTimeout(700)
      check(await shown.locator('dl').count()===1,on+'and a second press goes back to the page before')
      await sound.click(); await page.waitForTimeout(500); await sound.click(); await sound.click(); await page.waitForTimeout(800)
      check(/plays in|on this pc/i.test(await here()),on+'however fast it is pressed')
      await page.getByRole('button',{name:'More',exact:true}).click(); await page.waitForTimeout(400); await clean('in a song\'s menu')
      if (engine==='webkit') return void await page.close() // it cannot play what stands in for songs here
      await page.getByRole('menuitem',{name:/Choose another version/}).click(); await page.locator('dialog h3').first().waitFor(); await clean('among a song\'s versions')
      await page.keyboard.press('Escape'); await page.waitForTimeout(300)
      await page.getByRole('button',{name:'Lyrics',exact:true}).first().click(); await page.waitForTimeout(700); await clean('under the lyrics')
    }
    await page.getByRole('button',{name:'Library',exact:true}).first().click(); await page.waitForTimeout(600)
    await press('Import playlists'); await page.waitForTimeout(400); await clean('in the library')
    check(!errors.length,on+'no errors on the page'); if (errors.length) console.log(errors[0].slice(0,600))
    await page.close()
  }))
} finally { await browser.close(); await server.close?.(); server.httpServer?.close() }
assert.deepEqual(failed,[])
console.log(`${engine}: official releases and quiet sources passed`)
process.exit(0)
