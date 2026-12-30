import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const {chromium}=createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const server=await preview({preview:{host:'127.0.0.1',port:43128,strictPort:true}})
const browser=await chromium.launch({channel:'msedge',headless:true})
try {
 const page=await browser.newPage()
 await page.route('**/fixture',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}))
 await page.goto('http://127.0.0.1:43128/fixture')
 const css=readFileSync('src/parts/Backdrop.svelte','utf8').split('<style>')[1].split('</style>')[0]
 await page.setContent('<style>'+css+'body{background:black;--ink-1:white;--side:0px} i{animation:none!important}</style><div class="back"><i></i></div>')
 for (const [width,height] of [[390,844],[1440,900]]) {
   await page.setViewportSize({width,height})
   for(const name of ['0','0b','1','1b','2','2b']){
     const edge=await page.evaluate(async name=>{
       const img=new Image()
       img.src='/figures/'+name+'.webp'
       await img.decode()
       const el=document.querySelector('i')
       el.parentElement.classList.toggle('libraryArt',name.startsWith('0'))
       el.style.setProperty('--figure','url('+img.src+')')
       el.style.setProperty('--x',name.startsWith('1')?'250px':'204px')
       // The mask is fetched by itself and shows a moment after the picture above.
       const url=getComputedStyle(el).maskImage.match(/url\("(.+?)"\)/)[1]
       while(!performance.getEntriesByName(url).length)await new Promise(requestAnimationFrame)
       for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
       return Math.floor(el.getBoundingClientRect().bottom)
     },name)
     const png=await page.screenshot()
     const [peak,end]=await page.evaluate(async ([data,edge])=>{
       const img=new Image()
       img.src='data:image/png;base64,'+data
       await img.decode()
       const c=document.createElement('canvas')
       c.width=img.width;c.height=img.height
       const ctx=c.getContext('2d')
       ctx.drawImage(img,0,0)
       const max=(y,h)=>ctx.getImageData(0,y,c.width,h).data.reduce((m,v,i)=>i%4===0?Math.max(m,v):m,0)
       return [max(0,edge),max(edge-5,6)]
     },[png.toString('base64'),edge])
     console.log(width,name,peak,end)
     assert(peak>0 && end===0)
   }
 }
} finally {await browser.close();server.httpServer.close()}
