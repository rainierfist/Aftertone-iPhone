// Music videos always have a picture with something in it: when the official list gives none, when all there is out of
// the film is black, and when an address leads nowhere. And how large videos may be is chosen in Settings.
import {createRequire} from 'node:module'
import {deflateSync,crc32} from 'node:zlib'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const {chromium} = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const port = 43187
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true},build:{outDir:process.env.DIST || 'dist'}})
const browser = await chromium.launch({channel:'msedge',headless:true})
const chunk = (type,data)=>{const b=Buffer.concat([Buffer.from(type),data]),n=Buffer.alloc(4),c=Buffer.alloc(4);n.writeUInt32BE(data.length);c.writeUInt32BE(crc32(b));return Buffer.concat([n,b,c])}
function png(lively){ // a picture with something in it, or a black one
  const w=320,h=180,rows=Buffer.alloc(h*(w*3+1)),head=Buffer.alloc(13)
  if(lively)for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<3;c++)rows[y*(w*3+1)+1+x*3+c]=(Math.floor(x/10)*67+Math.floor(y/10)*41+c*30)%200+40
  head.writeUInt32BE(w,0);head.writeUInt32BE(h,4);head[8]=8;head[9]=2
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}
const good = png(true), black = png(false)
const url = 'https://open.spotify.com/artist/3TVXtAsR1Inumwj472S9r4', by = [['Drake','3TVXtAsR1Inumwj472S9r4']]
const artist = {id:1,title:'Drake',kind:'artist',art:'https://pictures.test/drake.png',url}
const answer = {
  search:{artists:[artist],tracks:[],albums:[],playlists:[]},
  spotify_page:{url,name:'Drake',art:artist.art,followers:9,listeners:1,story:'',plays:{},albums:[],related:[],appears:[],lists:[],tracks:[]},
  home:{world:[],picked:[],indonesia:[],releases:[],like:[],artists:[],albums:[],playlists:[]},
  about:{videos:[{id:'yt:blackfilm01',title:'All Black',artist:'Drake'},{id:'yt:goodfilm001',title:'Good Film',artist:'Drake'}],plays:[]},
  official_videos:[{id:'a',title:'Without Anything',by,art:''},{id:'b',title:'Nowhere At All',by,art:''},{id:'c',title:'Black Still',by,art:'https://pictures.test/ab6742d3-black.png'},{id:'d',title:'Gone Still',by,art:'https://pictures.test/ab6742d3-gone.png'}],
  lyrics:[],words_ready:false,words_saved:null,portrait:'',
}
const reply = (cmd,args,lib)=>{
  if(cmd==='library')return {rev:1,library:lib}
  if(cmd==='save'){Object.assign(lib,args.changes);return {rev:2}}
  if(cmd==='search_source'||cmd==='videos')return /Without Anything/.test(args.query)?[{id:'yt:goodfilm002',title:'Drake - Without Anything (Official Video)',artist:'Drake'}]:[]
  if(cmd==='lookup')return {art:'https://pictures.test/cover.png'}
  return answer[cmd] ?? []
}
try {
  for (const phone of [false,true]) {
    const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone,isMobile:phone}), lib = {}, errors = []
    page.setDefaultTimeout(12000)
    page.on('pageerror',e=>errors.push(e.stack))
    await page.exposeFunction('reply',(cmd,args)=>reply(cmd,args,lib))
    if (phone) await page.addInitScript(()=>{window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{const {cmd,args}=JSON.parse(raw);return cmd==='aftertone'?window.reply(args.cmd,args):window.reply(cmd,args)}}}}})
    else await page.route('**/api/*',async r=>r.fulfill({json:reply(r.request().url().split('/').pop(),r.request().postDataJSON() ?? {},lib)}))
    await page.route(/i\.ytimg\.com|pictures\.test/,r=>{
      const u=r.request().url()
      if(/gone/.test(u))return r.fulfill({status:404})
      r.fulfill({body:/black/.test(u)?black:good,contentType:'image/png',headers:{'access-control-allow-origin':'*'}})
    })
    await page.goto(`http://127.0.0.1:${port}/`)
    if (phone) { await page.getByRole('button',{name:'Search',exact:true}).click(); await page.locator('[data-mobile-page="search"]').waitFor() }
    await page.locator('#search').fill('Drake')
    await page.locator('.star').first().waitFor()
    await page.waitForTimeout(1200)
    await page.locator('.star').getByText('Drake',{exact:true}).first().click()
    const row = page.locator('section',{has:page.getByRole('heading',{name:'Music videos'})}).last()
    await row.scrollIntoViewIfNeeded()
    await row.getByRole('button',{name:'Show all'}).click()
    await row.evaluate(async r=>{for(const a of r.querySelectorAll('article')){a.scrollIntoView({block:'center'});await new Promise(f=>setTimeout(f,120))}})
    await page.waitForFunction(()=>{const all=[...document.querySelectorAll('.film .lens')];return all.length>=6&&all.every(l=>l.querySelector('img')?.naturalWidth)})
    await page.waitForTimeout(700)
    const shown = Object.fromEntries(await row.locator('article').evaluateAll(all=>all.map(a=>[a.querySelector('strong').innerText,a.querySelector('.lens img').src])))
    assert.equal(Object.keys(shown).length,6)
    for (const [name,src] of Object.entries(shown)) assert(!/black|gone/.test(src),`${name} shows ${src}`)
    assert.match(shown['Without Anything'],/goodfilm002/,'a film is looked for when the list has none')
    assert.match(shown['Good Film'],/goodfilm001/)
    // How large videos may be is kept. A plain browser has no settings.
    if (phone) {
      await page.getByRole('button',{name:'Library',exact:true}).click()
      await page.locator('main .row',{hasText:'Settings'}).click()
      const sizes = page.getByRole('radiogroup',{name:/^Video quality/})
      await sizes.first().waitFor()
      assert.equal(await sizes.count(),2)
      assert.equal(await sizes.last().getByRole('radio',{checked:true}).innerText(),'1080p')
      await sizes.last().getByRole('radio',{name:'480p'}).click()
      await page.waitForTimeout(600)
      await page.screenshot({path:'stills-settings.png'})
      assert.deepEqual(lib.film,{pc:'1080p',wifi:'1080p',cellular:'480p'})
    }
    assert.deepEqual(errors,[])
    console.log(phone?'phone':'window','pictures and sizes are right')
    await page.close()
  }
} finally { await browser.close(); server.httpServer.closeAllConnections?.(); await server.close() }
