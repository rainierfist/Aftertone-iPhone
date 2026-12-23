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
       if(args.cmd==='artist')return {name,art,fans:3200000,albums:[],related:[],tracks:[]}
       if(args.cmd==='portrait'||args.cmd==='more_photos')return new Promise(()=>{})
     }
     return []
   }}}}
 })
 for(const name of ['Travis Scott','Drake']){
   await p.goto('http://127.0.0.1:43129/')
   await p.getByRole('button',{name:'Search',exact:true}).click()
   await p.locator('#search').fill(name)
   for(const page of ['search','artist']){
     if(page==='artist'){
       await p.getByText(name,{exact:true}).last().click()
       await p.getByText('Change picture').waitFor()
     }
     const img=p.locator('.nativePortrait').last()
     await img.evaluate(el=>el.decode())
     await p.waitForTimeout(800)
     assert((await img.getAttribute('src')).includes(name==='Drake'?'drake.jpg':'dzcdn'))
     await p.screenshot({path:name.split(' ')[0]+page+'.png'})
     console.log(name,page,await img.boundingBox())
   }
 }
} finally {await browser.close();server.httpServer.close()}
