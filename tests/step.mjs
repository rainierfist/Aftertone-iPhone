// The iPhone and the PC stay in step: met for the first time, changed on both, deleted, photos, away from home,
// the PC faster, set up anew, and the code of a PC. The iPhone's native side and the PC are played by this file.
import {createRequire} from 'node:module'
import {preview} from 'vite'
import assert from 'node:assert/strict'
const pw = createRequire(import.meta.url)(process.argv[2] || 'playwright-core'), webkit = process.argv[3] === 'webkit'
const port = webkit ? 43192 : 43191
const server = await preview({preview:{host:'127.0.0.1',port,strictPort:true},build:{outDir:process.env.DIST || 'dist'}})
const browser = await (webkit ? pw.webkit.launch() : pw.chromium.launch({channel:'msedge'}))
const s = (id,more={})=>({id,title:'Song '+id,artist:'Artist '+id,album:'',duration:200,art:'',explicit:false,...more}), KEY='0123456789abcdef0123456789abcdef'
const home = {world:[],picked:[],indonesia:[],releases:[],like:[],artists:[],albums:[],playlists:[]}
const PC = {rev:1000,on:true,key:KEY,photos:{'http://stream.localhost/picture/00ff.jpg':'PCPHOTO'},library:{volume:0.3,liked:[s('b'),s('a')],history:[s('a')],playlists:[
  {id:'pc1',title:'Road Trip',tracks:[s('a')],cover:'http://stream.localhost/picture/00ff.jpg'},{id:'pc2',title:'Only PC',tracks:[s('b')]}]},asked:[]}
const phone = {rev:1,library:{volume:0.9,liked:[s('c')],history:[s('c')],playlists:[{id:'ph1',title:'road trip',tracks:[s('c')]},{id:'ph2',title:'Only iPhone',tracks:[s('c')],cover:'/picture/PH.jpg'}]},photos:{'/picture/PH.jpg':'PHPHOTO'},invited:''}
let n = 0, before = null
function pc({at,key,path,body,raw}) {
  if (!PC.on) throw Error('Your PC did not answer')
  if (key !== PC.key) return {status:401,at:0,body:''}
  const args = body && JSON.parse(body), say = (v)=>({status:200,at:at[0]==='192.168.2.9'?1:0,body:JSON.stringify(v)})
  PC.asked.push(path)
  if (path.startsWith('/stream/picture/')) return {...say(0),body:PC.photos['http://stream.localhost'+path.slice(7)] ?? ''}
  if (path === '/api/library') return say({rev:PC.rev,library:args.since===PC.rev?null:PC.library})
  if (path === '/api/picture') { delete PC.photos[args.old]; if (!args.data) return say(''); const url=`http://stream.localhost/picture/${(++n).toString(16)}.jpg`; PC.photos[url]=args.data; return say(url) }
  if (path === '/api/save') {
    before?.(); before = null
    if (args.rev !== PC.rev) return say({rev:PC.rev,library:PC.library})
    assert(!('volume' in args.changes) && !('sync' in args.changes))
    Object.assign(PC.library,args.changes); return say({rev:++PC.rev})
  }
  throw Error(path)
}
function native(raw) {
  const {cmd,args} = JSON.parse(raw)
  if (cmd==='library') return args.since===phone.rev?{rev:phone.rev}:{rev:phone.rev,library:phone.library}
  if (cmd==='save') { Object.assign(phone.library,args.changes); return {rev:++phone.rev} }
  if (cmd==='pc') return pc(args)
  if (cmd==='invited') { const url=phone.invited; phone.invited=''; return url }
  if (cmd==='photo') return phone.photos[args.url] ?? ''
  if (cmd==='picture') { delete phone.photos[args.old]; if (!args.data) return ''; const url=`/picture/N${++n}.jpg`; phone.photos[url]=args.data; return url }
  if (cmd==='local_tracks') return []
  if (cmd==='aftertone') return args.cmd==='home'?home:[]
  return null
}
const ids = (l=[])=>l.map(x=>x.id).join(' '), lists = (l)=>Object.fromEntries(l.playlists.map(p=>[p.title.toLowerCase(),ids(p.tracks)]))
const plain = (l)=>JSON.stringify([ids(l.liked),ids(l.history),(l.playlists??[]).map(p=>[p.id,p.title,ids(p.tracks),!!p.cover])])
try {
  const page = await browser.newPage({viewport:{width:390,height:844},...(webkit?{}:{hasTouch:true,isMobile:true})}), errors = []
  page.setDefaultTimeout(9000)
  page.on('pageerror',e=>errors.push(e.stack)); page.on('console',m=>/sync/.test(m.text())&&errors.push(m.text()))
  await page.exposeFunction('nativeSide',(raw)=>{ try { return {ok:native(raw)??null} } catch(e) { return {no:e.message} } })
  await page.addInitScript(()=>{ window.webkit={messageHandlers:{aftertone:{postMessage:async raw=>{ const r=await window.nativeSide(raw); if('no' in r)throw Error(r.no); return r.ok }}}} })
  await page.goto(`http://127.0.0.1:${port}/`)
  const until = async (what,test,ms=9000)=>{ for(const end=Date.now()+ms;Date.now()<end;){ if(await test())return; await page.waitForTimeout(60) } assert.fail(what+' '+JSON.stringify([phone.library,PC.library,errors]).slice(0,1500)) }
  const step = async (what)=>{ await page.evaluate(()=>[...document.querySelectorAll('.pill')].find(b=>b.innerText==='Sync now').click()); await until(what,()=>plain(phone.library)===plain(PC.library)) }

  // The code opens Settings and waits for a yes.
  phone.invited = `aftertone://pair?at=192.168.2.9&host=LIVING-PC&key=${KEY}`
  await page.evaluate(()=>dispatchEvent(new Event('invited')))
  await page.getByText('Connect to LIVING-PC?').waitFor()
  assert.equal(PC.asked.length,0)
  await page.waitForTimeout(600); await page.evaluate(()=>document.querySelector('main').scrollTo(0,0)) // the way there may be cut short
  await until('the question is in sight',()=>page.evaluate(()=>{ const b=[...document.querySelectorAll('.pill')].find(b=>b.innerText==='Connect').getBoundingClientRect(); return b.top>80&&b.bottom<innerHeight-90 }))
  if (process.env.SHOT) { await page.getByText('Connect to LIVING-PC?').scrollIntoViewIfNeeded(); await page.waitForTimeout(500); await page.screenshot({path:process.env.SHOT+'1.png'}) }
  await page.getByRole('button',{name:'Connect',exact:true}).click()
  await until('first meeting',()=>plain(phone.library)===plain(PC.library)&&phone.library.sync)
  assert.deepEqual(new Set(ids(PC.library.liked).split(' ')),new Set(['a','b','c']))
  assert.deepEqual(lists(PC.library),{'road trip':'c a','only iphone':'c','only pc':'b'})
  assert.equal(phone.library.volume,0.9); assert.equal(PC.library.volume,0.3)
  const shown = (l,photos)=>Object.fromEntries(l.playlists.map(p=>[p.title.toLowerCase(),photos[p.cover]]))
  assert.deepEqual(shown(phone.library,phone.photos),{'road trip':'PCPHOTO','only iphone':'PHPHOTO','only pc':undefined})
  assert.deepEqual(shown(PC.library,PC.photos),shown(phone.library,phone.photos))
  assert.deepEqual(phone.library.sync.at,['LIVING-PC.local','192.168.2.9']) // it answered by its name
  await page.getByText('is in sync, checked just now').waitFor()
  if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({path:process.env.SHOT+'2.png'}) }

  // Changed on the PC: liked, unliked, a playlist deleted. The iPhone hears of it by itself.
  PC.library.liked=[s('d'),...PC.library.liked.filter(t=>t.id!=='b')]; PC.library.playlists=PC.library.playlists.filter(p=>p.title!=='Only PC'); PC.rev++
  await step('from the PC')
  assert(ids(phone.library.liked).startsWith('d')&&!ids(phone.library.liked).includes('b')); assert(!('only pc' in lists(phone.library)))

  // Away: both go on by themselves, and come together once back at home.
  PC.on = false
  await page.evaluate(()=>[...document.querySelectorAll('.pill')].find(b=>b.innerText==='Sync now').click())
  await page.getByText('It goes on by itself').waitFor()
  const open = (p)=>page.evaluate((p)=>{ const b=[...document.querySelectorAll('button,a')].find(b=>b.innerText.trim()===p&&b.offsetParent); b?.click(); return !!b },p)
  phone.library.playlists=phone.library.playlists.filter(p=>p.title!=='Only iPhone'); phone.library.liked=[s('e'),...phone.library.liked]; phone.rev++ // as if done in the app
  await page.waitForTimeout(4600) // it reads its own library every four seconds
  PC.library.liked=[s('f'),...PC.library.liked]; PC.library.playlists[0].tracks.push(s('g')); PC.rev++
  PC.on = true
  // And the PC changes something in the very moment.
  before = ()=>{ PC.library.history=[s('h'),...PC.library.history]; PC.rev++ }
  await step('back at home')
  for (const id of ['e','f','d']) assert(ids(PC.library.liked).split(' ').includes(id),id)
  assert(ids(PC.library.history).startsWith('h')); assert.equal(lists(phone.library)['road trip'],'c a g'); assert(!('only iphone' in lists(PC.library)))
  await until('its photo is gone there too',()=>!Object.values(PC.photos).includes('PHPHOTO'))
  // Nothing new: nothing is saved.
  const [r1,r2]=[phone.rev,PC.rev]; await page.evaluate(()=>[...document.querySelectorAll('.pill')].find(b=>b.innerText==='Sync now').click()); await page.waitForTimeout(600); assert.deepEqual([phone.rev,PC.rev],[r1,r2])

  // The PC was set up anew and has nothing: the iPhone gives it everything back.
  PC.library={}; PC.rev=9000
  const had=plain(phone.library); await step('set up anew'); assert.equal(plain(PC.library),had)

  // All phones signed out.
  PC.key='f'.repeat(32)
  await page.evaluate(()=>[...document.querySelectorAll('.pill')].find(b=>b.innerText==='Sync now').click())
  await page.getByText('needs a new code').waitFor()
  await page.getByRole('button',{name:'Disconnect'}).click(); await page.getByText('Keep the same likes').waitFor(); assert.equal(phone.library.sync,null)
  assert.equal(plain(phone.library),had)
  // A code from elsewhere.
  for (const bad of ['aftertone://pair?at=8.8.8.8&host=X&key='+KEY,'aftertone://pair?at=192.168.1.1&host=X&key=1']) { phone.invited=bad; await page.evaluate(()=>dispatchEvent(new Event('invited'))); await page.getByText('That code is not from Aftertone.').first().waitFor(); assert.equal(await page.getByText('Connect to').count(),0) }
  assert.deepEqual(errors,[])
  console.log('in step passed')
} finally { await browser.close(); await server.close() }
