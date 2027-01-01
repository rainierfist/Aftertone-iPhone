import {createServer} from 'node:http'
import {readFileSync,readdirSync} from 'node:fs'
const dir=new URL('.',import.meta.url)
const files={'/song.webm':['audio/webm',readFileSync(new URL('song.webm',dir))],'/plain.m4a':['audio/mp4',readFileSync(new URL('plain.m4a',dir))]}
// A film in three sizes, as YouTube hands them to an iPhone.
for(const f of readdirSync(new URL('film/',dir)))files['/film/'+f]=[f.endsWith('.ts')?'video/mp2t':'application/vnd.apple.mpegurl',readFileSync(new URL('film/'+f,dir))]
let gone=0
createServer((q,r)=>{
  const path=q.url.split('?')[0]
  if(path==='/gap'){gone=Date.now()+3000;return r.end()}
  if(Date.now()<gone)return q.socket.destroy()
  if(!files[path])return r.writeHead(404).end()
  const [type,d]=files[path],m=/bytes=(\d+)-(\d*)/.exec(q.headers.range||''),h={'Content-Type':type,'Accept-Ranges':'bytes'}
  if(!m){r.writeHead(200,{...h,'Content-Length':d.length});return r.end(d)}
  const a=+m[1],b=Math.min(m[2]?+m[2]:d.length-1,d.length-1)
  // As slow as YouTube is from here: a tenth of a second.
  setTimeout(()=>{r.writeHead(206,{...h,'Content-Range':`bytes ${a}-${b}/${d.length}`,'Content-Length':b-a+1});r.end(d.subarray(a,b+1))},100)
}).listen(8125,'127.0.0.1')
// The PC the iPhone keeps in step with: one liked song, a playlist with a photo, and the rule about late changes.
const song=(id)=>({id:'dz:'+id,title:'From the PC '+id,artist:'Somebody',album:'',duration:200,art:'',explicit:false}),photo=Buffer.concat([Buffer.from([0xff,0xd8]),Buffer.alloc(3e5,65)])
const pc={rev:7,library:{liked:[song(901)],history:[],playlists:[{id:'frompc',title:'From the PC',tracks:[song(901)],cover:'http://stream.localhost/picture/00aa.jpg'}]}}
createServer(async(q,r)=>{
  if(q.headers.cookie!=='aftertone='+'ab'.repeat(16))return r.writeHead(401).end()
  let t='';for await(const d of q)t+=d
  const a=t?JSON.parse(t):{},say=(v)=>{const d=Buffer.isBuffer(v)?v:Buffer.from(JSON.stringify(v));r.writeHead(200,{'Content-Length':d.length});r.end(d)}
  if(q.url==='/stream/picture/00aa.jpg')return say(photo)
  if(q.url==='/api/library')return say({rev:pc.rev,library:a.since===pc.rev?null:pc.library})
  if(q.url==='/api/save'){if(a.rev!==pc.rev)return say({rev:pc.rev,library:pc.library});Object.assign(pc.library,a.changes);return say({rev:++pc.rev})}
  r.writeHead(404).end()
}).listen(4780,'0.0.0.0')
