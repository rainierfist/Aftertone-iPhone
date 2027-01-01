// Every song the listener plays or keeps stands on the album it was officially released on, asked about once. A cover
// that comes with a frame gives way to the released one, if that shows the same picture, and bars that belong to one stay. `webkit` as the third argument is Safari's engine, for the
// phone alone and without the covers: on Windows it loads none that wait to be in sight (tests/mac looks at those).
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
import {crc32,deflateSync} from 'node:zlib'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const engine = process.argv[3] || 'chromium'
const port = 43191 + (engine==='webkit')
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true}})
const browser = await (engine==='webkit' ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge',headless:true}))
// Covers by their mark: `f…` have a frame, `a…` have none.
const cover = (mark)=>`https://cdn-images.dzcdn.net/images/cover/${mark}/500x500-000000-80-0-0.jpg`
const WHOLE = 'https://i.scdn.co/image/ab67616d0000b2730000000000000000000000aa', BOTH = 'https://i.scdn.co/image/ab67616d0000b2730000000000000000000000ff', EDITION = 'https://i.scdn.co/image/ab67616d0000b2730000000000000000000000bb', BARRED = 'https://i.scdn.co/image/ab67616d0000b2730000000000000000000000cc'
const chunk = (name,data)=>{ const body = Buffer.concat([Buffer.from(name),data]), out = Buffer.alloc(body.length+8); out.writeUInt32BE(data.length); body.copy(out,4); out.writeUInt32BE(crc32(body),body.length+4); return out }
const png = (dot,n=200)=>{
  const rows = Buffer.alloc((n*3+1)*n), head = Buffer.alloc(13)
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) rows.set(dot(x/n,y/n),y*(n*3+1)+1+x*3)
  head.writeUInt32BE(n); head.writeUInt32BE(n,4); head.set([8,2],8)
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}
const inside = (x,y)=>Math.hypot(x-.5,y-.5)<.28?[238,153,68]:x>.6&&y<.25?[119,204,51]:[34,17,68]
const whole = png(inside), framed = png((x,y)=>Math.min(x,y,1-x,1-y)<.083?[255,255,255]:inside((x-.083)/.834,(y-.083)/.834))
const edition = png((x,y)=>x+y<.8?[238,153,68]:[34,17,68]), barred = png((x,y)=>y<.1||y>.9?[200,30,30]:inside(x,(y-.1)/.8))
const rate = 8000, wav = Buffer.alloc(44+rate*120,128)
wav.write('RIFF',0); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22); wav.writeUInt32LE(rate,24); wav.writeUInt32LE(rate,28); wav.writeUInt16LE(1,32); wav.writeUInt16LE(8,34); wav.write('data',36); wav.writeUInt32LE(wav.length-44,40)
const song = (id,title,album,more={})=>({id,title,artist:'Dewa 19',album,albumId:5,artistId:12799,duration:333,art:cover('a1'),...more})
const single = song('dz:1','Aku Milikmu','Aku Milikmu'), kept = song('dz:2','Kangen','Kangen'), fine = song('dz:3','Pupus','Cintailah Cinta')
const album = {kind:'Album',title:'Terbaik',subtitle:'Dewa 19',detail:'1999',art:cover('f1'),tracks:[song('dz:9','Cukup Siti Nurbaya','Terbaik',{art:cover('f1')})]}
const cards = [['f1','Terbaik'],['f2','Really framed'],['f3','Another edition'],['b1','Barred'],['b2','Padded'],['a2','Whole']].map(([m,title],i)=>({kind:'album',id:20+i,title,subtitle:'Dewa 19',art:cover(m)}))
const failed = []
const check = (ok,what)=>{ if (!ok) failed.push(what); console.log(ok?'  ok ':'  FAILED ',what) }
try {
  await Promise.all((engine==='webkit'?['phone']:['phone','window']).map(async (layout)=>{
    const phone = layout==='phone', on = `${layout}: `
    const context = await browser.newContext({viewport:phone?{width:390,height:844}:{width:1360,height:860},hasTouch:phone,isMobile:phone})
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    await page.route(/dzcdn\.net|scdn\.co/,r=>r.fulfill({contentType:'image/png',headers:{'access-control-allow-origin':'*'},body:/cover\/f|ff$/.test(r.request().url())?framed:/bb$/.test(r.request().url())?edition:/cover\/b|cc$/.test(r.request().url())?barred:whole}))
    await page.route('http://stream.localhost/**',r=>{
      const [,from,to] = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range ?? 'bytes=0-'), end = to ? +to : wav.length-1
      return r.fulfill({status:206,headers:{'Access-Control-Allow-Origin':'*','Content-Type':'audio/wav','Accept-Ranges':'bytes','Content-Range':`bytes ${+from}-${end}/${wav.length}`},body:wav.subarray(+from,end+1)})
    })
    const errors = [], asked = []
    let away = true // no answer yet, as when offline
    page.on('pageerror',e=>/ResizeObserver loop/.test(String(e)) || errors.push(String(e)+' '+(e.stack ?? '')))
    const answer = {
      home:{world:[],picked:[],indonesia:[fine],releases:[],like:[],artists:[],albums:cards,playlists:[]}, save:{rev:2},
      library:{rev:1,library:{history:[single,kept],playlists:[]}}, lookup:null, words_ready:false, words_saved:null, portrait:'', album,
      resolve:{key:'none',duration:333,source:'',codec:'Opus',kbps:134},
    }
    await page.exposeFunction('reply',async (cmd,args)=>{
      asked.push([cmd,args])
      if (cmd==='library' && args.since) return {rev:args.since}
      if (cmd==='official') return away ? [] : [{id:args.query}]
      if (cmd==='release') return args.track.id==='dz:3' ? args.track : {...args.track,album:'Format Masa Depan',albumId:null,albumUrl:'https://open.spotify.com/album/4eEU7HKuOnfbovQM9mISBy',art:WHOLE}
      if (cmd==='full_covers') return args.album==='Really framed' ? [BOTH] : args.album==='Another edition' ? [EDITION] : args.album==='Barred' ? [BARRED] : [WHOLE]
      return cmd in answer ? answer[cmd] : []
    })
    if (phone) await page.addInitScript(()=>{ window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
      const {cmd,args}=JSON.parse(raw)
      if(cmd==='expiry')return Date.now()+3e8
      if(cmd==='start'){ const id=args.queue[args.index].id; setTimeout(()=>window.aftertoneState({id,index:args.index,generation:args.generation,serial:args.generation,playing:true,time:1,rate:1,duration:333,videoId:'abc',sound:{codec:'Opus',kbps:134}}),50); return reply(cmd,args) }
      return reply(cmd==='aftertone'?args.cmd:cmd,args)
    }}}} })
    else await page.addInitScript(()=>{
      window.isTauri=true
      window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback:()=>1,invoke:async(cmd,{cmd:c,args}={})=>cmd==='api'?reply(c,args):null}
    })
    const shown = page.locator('.pageView:not([hidden]):not(.left)')
    const src = (title)=>shown.locator('.open, article',{hasText:title}).locator('img').first().getAttribute('src')
    const count = (cmd)=>asked.filter(([c])=>c===cmd).length
    const saved = (id)=>asked.filter(([c,a])=>c==='save' && a.changes.history).at(-1)?.[1].changes.history.find(t=>t.id===id)
    await page.goto(`http://127.0.0.1:${port}/`)
    await page.locator('.deck canvas').first().waitFor()
    await shown.getByText('Really framed').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(2200)
    if (engine!=='webkit') {
      check(await src('Terbaik')===WHOLE.replace('b273','1e02') || await src('Terbaik')===WHOLE,on+'a framed cover gives way to the released one: '+await src('Terbaik'))
      check((await src('Really framed')).includes('/f2/'),on+'one that was released with its frame stays')
      await shown.getByText('Another edition').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(1500)
      check((await src('Another edition')).includes('/f3/'),on+'nor does the cover of another edition take its place')
      await shown.getByText('Barred').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(1200)
      check((await src('Barred')).includes('/b1/') && await shown.locator('article',{hasText:'Barred'}).locator('img').first().evaluate((i)=>i.style.scale==='' || i.style.scale==='1'),on+'bars that belong to a cover are not cut off')
      await shown.getByText('Padded').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(1200)
      check((await src('Padded')).includes('0000aa'),on+'but one that was only padded with them gives way: '+await src('Padded'))
      check(!asked.some(([c,a])=>c==='full_covers' && a.album==='Whole'),on+'one without a frame is not looked up')
      check(asked.filter(([c,a])=>c==='full_covers' && a.album==='Terbaik').length===1,on+'and each is looked up once')
    }

    // Offline nothing changes, and it is not taken for an answer.
    await page.locator('#search').fill(''); await page.getByRole('button',{name:'Library',exact:true}).first().click()
    const recent = shown.getByRole('button',{name:/recently played/i}).first(); await recent.click(); await shown.locator('ol li').nth(1).waitFor()
    away = false
    await shown.locator('ol button.main').first().click(); await page.waitForTimeout(1800)
    check(saved('dz:1')?.album==='Format Masa Depan' && saved('dz:1').art===WHOLE && saved('dz:1').albumId===null,on+'a song that is played moves to its album, and so does what is kept of it')
    if (phone) check(asked.filter(([c])=>c==='queue').at(-1)[1].queue[0].art===WHOLE,on+'the lock screen gets the released cover')
    else { await shown.locator('li',{hasText:'Aku Milikmu'}).waitFor(); check((await shown.locator('ol').innerText()).includes('Format Masa Depan'),on+'the list shows it: '+(await shown.locator('ol').innerText()).replace(/\s+/g,' ')) }
    const query = asked.find(([c])=>c==='official')[1]
    check(query.query==='Aku Milikmu Dewa 19' && query.later===true,on+'it is asked for as something that can wait')

    // From an album's own page it stays on that album.
    await page.getByRole('button',{name:'Home',exact:true}).first().click(); await page.waitForTimeout(500)
    await shown.getByRole('button',{name:/terbaik/i}).first().click(); await shown.locator('ol li').first().waitFor()
    if (engine!=='webkit') check((await shown.locator('.case img, header img').first().getAttribute('src')).includes('0000aa'),on+'the album\'s page shows the released cover')
    await shown.locator('ol button.main').first().click(); await page.waitForTimeout(1500)
    check(saved('dz:9')?.album==='Terbaik' && !asked.some(([c,a])=>c==='official' && /siti/i.test(a.query)),on+'a song played from an album stays on it')

    // The rest of what is kept follows by itself, and after a restart nothing is asked again.
    for (let i=0;i<60 && saved('dz:2')?.album!=='Format Masa Depan';i++) await page.waitForTimeout(400)
    check(saved('dz:2')?.album==='Format Masa Depan',on+'songs that are only kept are put right in the background')
    answer.library.library.history = asked.filter(([c,a])=>c==='save' && a.changes.history).at(-1)[1].changes.history
    const before = [count('official'),count('full_covers')]
    await page.reload(); await page.locator('.deck canvas').first().waitFor(); await page.waitForTimeout(19000)
    check(count('official')===before[0] && count('full_covers')===before[1],on+'nothing is asked twice, also after a restart')
    check(!errors.length,on+'no errors on the page'); if (errors.length) console.log(errors[0].slice(0,600))
    await context.close()
  }))
} finally { await browser.close(); await server.close?.(); server.httpServer?.close() }
assert.deepEqual(failed,[])
console.log(`${engine}: albums and covers as released passed`)
process.exit(0)
