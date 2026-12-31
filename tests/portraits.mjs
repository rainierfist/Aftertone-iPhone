import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const server=await preview({preview:{host:'127.0.0.1',port:43129,strictPort:true}})
const browser=await chromium.launch({channel:'msedge',headless:true})
try {
 const p=await browser.newPage({viewport:{width:390,height:844}})
 p.on('pageerror',e=>console.log(e.message))
 p.setDefaultTimeout(9500)
 await p.addInitScript(()=>{
   window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{
     const {cmd,args}=JSON.parse(raw)
     if(cmd==='library')return {rev:1,library:{}}
     if(cmd==='aftertone'){
       const name=args.query || window.artistName
       const art='https://cdn-images.dzcdn.net/images/artist/8d8316146026d7e6ce377e314536df62/1000x1000-000000-80-0-0.jpg'
       if(args.cmd==='search'){
         window.artistName=name
         return {artists:[{id:4495513,title:name,kind:'artist',art}],tracks:[],albums:[],playlists:[]}
       }
       if(args.cmd==='spotify_page')return {url:'https://open.spotify.com/artist/'+args.id,name,art,followers:3200000,listeners:1,story:'',plays:{},albums:[],related:[],appears:[],lists:[],tracks:[]}
       if(args.cmd==='portrait'||args.cmd==='more_photos')return new Promise(()=>{})
     }
     return []
   }}}}
 })
 for(const name of ['Travis Scott','Drake']){
   await p.goto('http://127.0.0.1:43129/')
   await p.getByRole('button',{name:'Search',exact:true}).click()
   await p.locator('[data-mobile-page="search"]').waitFor()
   await p.locator('#search').fill(name)
   for(const page of ['search','artist']){
     if(page==='artist'){
       await p.getByText(name,{exact:true}).last().click()
       await p.getByText('Change picture').waitFor()
     }
     const img=p.locator('.nativePortrait').last()
     await img.evaluate(el=>el.decode())
     await p.waitForTimeout(800)
     // Large enough to stay sharp; one with too little in it is shown sharpened, as a picture of its own.
     assert.match(await img.getAttribute('src'),name==='Drake'?/drake\.jpg|^blob:/:/dzcdn|^blob:/)
     assert(await img.evaluate(e=>e.naturalWidth)>=1000,'the photo is not stretched')
     await p.screenshot({path:name.split(' ')[0]+page+'.png'})
     console.log(name,page,await img.boundingBox())
   }
 }
 const desktop=await browser.newPage({viewport:{width:1366,height:840}})
 const artist={title:'Drake',kind:'artist',art:'/artists/drake.jpg',id:246791}
 await desktop.route('**/api/*',r=>{
   const cmd=r.request().url().split('/').pop()
   return r.fulfill({json:cmd==='library'?{rev:1,library:{}}:cmd==='search'?{artists:[artist],tracks:[],albums:[],playlists:[]}:cmd==='spotify_page'?{url:'https://open.spotify.com/artist/3TVXtAsR1Inumwj472S9r4',name:'Drake',art:artist.art,followers:100000,listeners:1,story:'',plays:{},albums:[],related:[],appears:[],lists:[],tracks:[]}:/^official|^spotify/.test(cmd)?[]:{world:[{artist:'Drake',title:'Radio song',id:'1',duration:200,art:''}],picked:[],indonesia:[],releases:[],albums:[],playlists:[],artists:[],like:[]}})
 })
 await desktop.goto('http://127.0.0.1:43129/')
 await desktop.locator('.back img[data-set]').waitFor({timeout:30000})
 await desktop.waitForTimeout(1700)
 await desktop.screenshot({path:'desktop-home.png'})
 const deck=desktop.locator('.deck canvas').first()
 const bounds=await deck.boundingBox()
 assert(bounds.height > 1.3 * await deck.evaluate(el=>el.parentElement.clientHeight))
 await desktop.mouse.move(bounds.x+bounds.width*.69,bounds.y+bounds.height*.62)
 await desktop.mouse.down()
 await desktop.mouse.move(bounds.x+bounds.width*.69,bounds.y+bounds.height*.62-48,{steps:10})
 await desktop.waitForTimeout(900)
 await desktop.screenshot({path:'desktop-tilt.png'})
 await desktop.mouse.up()
 await desktop.locator('#search').fill('Drake')
 await desktop.locator('.star .who').filter({hasText:'Drake'}).click()
 await desktop.getByText('Change picture').waitFor()
 await desktop.locator('.back img[data-set]').last().waitFor({timeout:30000})
 await desktop.waitForTimeout(1400)
 await desktop.screenshot({path:'desktop-drake.png'})
} finally {await browser.close();server.httpServer.close()}
